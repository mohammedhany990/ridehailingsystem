package com.ridehailing.paymentservice.service;

import com.ridehailing.paymentservice.dto.PaymentResponse;
import com.ridehailing.paymentservice.dto.ReceiptResponse;
import com.ridehailing.paymentservice.entity.Payment;
import com.ridehailing.paymentservice.entity.PaymentStatus;
import com.ridehailing.paymentservice.event.PaymentEvent;
import com.ridehailing.paymentservice.event.RideEvent;
import com.ridehailing.paymentservice.exception.PaymentNotFoundException;
import com.ridehailing.paymentservice.kafka.PaymentEventPublisher;
import com.ridehailing.paymentservice.entity.AppSetting;
import com.ridehailing.paymentservice.repository.AppSettingRepository;
import com.ridehailing.paymentservice.repository.PaymentRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class PaymentService {

    private static final java.math.BigDecimal HUNDRED = new java.math.BigDecimal("100");

    private final PaymentRepository repository;
    private final StripeGateway stripeGateway;
    private final PaymentEventPublisher publisher;
    private final AppSettingRepository settings;

    @Value("${app.payments.currency:EGP}")
    private String defaultCurrency;

    @Value("${app.payments.default-amount:0}")
    private java.math.BigDecimal defaultAmount;

    @Value("${stripe.publishable-key:}")
    private String publishableKey;

    /**
     * Used only when the commission setting cannot be read. It is deliberately not zero: a failed
     * read must not silently pay the driver the whole fare, which is exactly how the two ledgers
     * drifted apart. An operator who wants the platform to take nothing sets the setting to 0.
     */
    @Value("${app.earnings.commission-fallback-percent:20}")
    private java.math.BigDecimal fallbackCommissionPercent;

    public java.util.Optional<com.ridehailing.paymentservice.entity.DriverEarningsDaily> earningsToday(UUID driverId) {
        java.time.LocalDate today = java.time.LocalDate.now(java.time.ZoneOffset.UTC);
        java.time.Instant from = today.atStartOfDay().toInstant(java.time.ZoneOffset.UTC);
        java.util.List<Payment> paid = repository.findByDriverIdAndStatusAndCreatedAtGreaterThanEqual(driverId, PaymentStatus.SUCCEEDED, from);
        if (paid == null || paid.isEmpty()) return java.util.Optional.empty();
        java.math.BigDecimal total = paid.stream().map(Payment::getAmount).reduce(java.math.BigDecimal.ZERO, java.math.BigDecimal::add);
        String currency = paid.get(0).getCurrency() != null ? paid.get(0).getCurrency() : "EGP";
        return java.util.Optional.of(com.ridehailing.paymentservice.entity.DriverEarningsDaily.builder()
                .driverId(driverId).earningDate(today).totalAmount(total).rideCount(paid.size()).currency(currency).build());
    }

    public boolean liveGateway() {
        return stripeGateway.enabled();
    }

    public String publishableKey() {
        return stripeGateway.enabled() ? publishableKey : null;
    }

    public Payment handleRideCompleted(RideEvent event) {
        return repository.findByRideId(event.rideId())
                .map(existing -> {
                    log.info("Payment already exists for ride {}, skipping (idempotent)", event.rideId());
                    return existing;
                })
                .orElseGet(() -> {
                    try {
                        return createPending(event);
                    } catch (org.springframework.dao.DataIntegrityViolationException e) {
                        log.info("Concurrent duplicate ride event for {}, returning existing payment", event.rideId());
                        return repository.findByRideId(event.rideId()).orElseThrow();
                    }
                });
    }

    private Payment createPending(RideEvent event) {
        java.math.BigDecimal amount = event.fareAmount() != null && event.fareAmount().signum() > 0
                ? event.fareAmount() : defaultAmount;
        Payment payment = Payment.builder()
                .id(UUID.randomUUID())
                .rideId(event.rideId())
                .riderId(event.riderId())
                .driverId(event.driverId())
                .amount(amount)
                .currency(event.currency() != null && !event.currency().isBlank() ? event.currency() : defaultCurrency)
                .status(PaymentStatus.PENDING)
                .paymentMethod("CARD")
                .tipAmount(java.math.BigDecimal.ZERO.setScale(2, java.math.RoundingMode.HALF_UP))
                .serviceFeeAmount(serviceFeeFor(amount))
                .createdAt(Instant.now())
                .build();
        return repository.save(payment);
    }

    /**
     * Commission on a fare, frozen onto the payment when it is created so a later rate change
     * never rewrites history. The rider is still charged the fare: the fee comes out of the
     * driver's side of it.
     *
     * <p>The rate is the operator's single setting, {@code app_settings.commission_percent} — the same
     * row the admin money screen writes and the payout ledger reads — so the driver's earnings and the
     * admin's commission cannot disagree. It is read here, once per payment, and the answer is frozen
     * onto the row. If the read fails the payment still goes through at the fallback rate rather than
     * blocking or, worse, freezing zero.
     */
    private java.math.BigDecimal serviceFeeFor(java.math.BigDecimal amount) {
        if (amount == null) return java.math.BigDecimal.ZERO.setScale(2, java.math.RoundingMode.HALF_UP);
        return amount.multiply(commissionRate()).setScale(2, java.math.RoundingMode.HALF_UP);
    }

    private java.math.BigDecimal commissionRate() {
        String why = null;
        try {
            java.util.Optional<AppSetting> row = settings.findById("commission_percent");
            if (row.isEmpty()) {
                why = "the commission_percent row is missing from app_settings";
            } else {
                String raw = row.get().getValue() == null ? "" : row.get().getValue().trim();
                try {
                    java.math.BigDecimal percent = new java.math.BigDecimal(raw);
                    if (percent.signum() < 0) {
                        why = "commission_percent is out of range (" + raw + ")";
                    } else {
                        return percent.divide(HUNDRED, 6, java.math.RoundingMode.HALF_UP);
                    }
                } catch (NumberFormatException e) {
                    why = "commission_percent is not a number (" + raw + ")";
                }
            }
        } catch (RuntimeException e) {
            why = "reading commission_percent failed (" + e.getClass().getSimpleName() + ")";
        }
        java.math.BigDecimal fallback = fallbackCommissionPercent == null
                ? new java.math.BigDecimal("20") : fallbackCommissionPercent;
        // A bare "using 20" cannot be told apart from a rate that legitimately is 20, so the reason
        // is part of the warning.
        log.warn("Commission rate fallback: {} - freezing this payment at {}%", why, fallback);
        return fallback.divide(HUNDRED, 6, java.math.RoundingMode.HALF_UP);
    }

    @Transactional
    public ChargeResult initiateCharge(UUID paymentId, UUID riderId) {
        Payment payment = findOwned(paymentId, riderId);
        if (payment.getStatus() == PaymentStatus.REQUIRES_CONFIRMATION) {
            ChargeResult resumed = resumeCharge(payment);
            if (resumed != null) {
                return resumed;
            }
            payment = repository.findById(paymentId).orElseThrow();
        }
        if (payment.getStatus() != PaymentStatus.PENDING && payment.getStatus() != PaymentStatus.FAILED) {
            throw new IllegalStateException("Payment is not chargeable in state " + payment.getStatus());
        }
        if (payment.getAmount() == null || payment.getAmount().signum() <= 0) {
            throw new IllegalStateException("Payment amount is not set for this ride, so it cannot be charged");
        }
        int claimed = repository.transition(
                paymentId,
                java.util.List.of(PaymentStatus.PENDING, PaymentStatus.FAILED),
                PaymentStatus.REQUIRES_CONFIRMATION,
                Instant.now());
        if (claimed == 0) {
            throw new IllegalStateException("Payment is already being charged");
        }
        GatewayIntent intent = stripeGateway.createPaymentIntent(
                payment.getAmount(), payment.getCurrency(), "ride-" + payment.getRideId());
        Payment current = repository.findById(paymentId).orElseThrow();
        current.setStripePaymentIntentId(intent.id());
        return new ChargeResult(repository.save(current), intent.clientSecret(), stripeGateway.enabled());
    }

    private ChargeResult resumeCharge(Payment payment) {
        if (!stripeGateway.enabled()) {
            return new ChargeResult(payment, null, false);
        }
        String intentId = payment.getStripePaymentIntentId();
        if (intentId == null || intentId.isBlank()) {
            return null;
        }
        Payment synced = syncStatus(intentId, stripeGateway.retrieveStatus(intentId));
        if (synced.getStatus() == PaymentStatus.SUCCEEDED) {
            return new ChargeResult(synced, null, true);
        }
        String clientSecret = stripeGateway.resumeClientSecret(intentId);
        if (clientSecret == null || clientSecret.isBlank()) {
            return null;
        }
        return new ChargeResult(synced, clientSecret, true);
    }

    public java.util.List<PaymentResponse> unsettledForRider(UUID riderId) {
        return repository.findByRiderIdAndStatusInOrderByCreatedAtDesc(
                        riderId,
                        java.util.List.of(PaymentStatus.PENDING, PaymentStatus.REQUIRES_CONFIRMATION, PaymentStatus.FAILED))
                .stream()
                .map(PaymentResponse::from)
                .toList();
    }

    public record ChargeResult(Payment payment, String clientSecret, boolean liveGateway) {
    }

    @Transactional
    public Payment syncStatus(String stripePaymentIntentId, String stripeStatus) {
        Payment payment = repository.findByStripePaymentIntentId(stripePaymentIntentId)
                .orElseThrow(() -> new PaymentNotFoundException("No payment for intent " + stripePaymentIntentId));
        PaymentStatus newStatus = switch (stripeStatus) {
            case "succeeded" -> PaymentStatus.SUCCEEDED;
            case "canceled", "payment_failed" -> PaymentStatus.FAILED;
            case "requires_payment_method" -> PaymentStatus.FAILED;
            default -> payment.getStatus();
        };
        if (newStatus != payment.getStatus()) {
            java.util.List<PaymentStatus> from = java.util.Arrays.stream(PaymentStatus.values())
                    .filter(st -> st != newStatus)
                    .toList();
            int changed = repository.transition(payment.getId(), from, newStatus, Instant.now());
            if (changed == 0) {
                return repository.findById(payment.getId()).orElseThrow();
            }
            Payment saved = repository.findById(payment.getId()).orElseThrow();
            String eventType = newStatus == PaymentStatus.SUCCEEDED ? "PAYMENT_SUCCEEDED" : "PAYMENT_FAILED";
            publisher.publish(PaymentEvent.of(
                    eventType, saved.getId(), saved.getRideId(), saved.getRiderId(), saved.getDriverId(),
                    saved.getAmount(), saved.getCurrency(), saved.getFailureReason()));
            return saved;
        }
        return payment;
    }

    @Transactional
    public Payment confirmSimulated(UUID paymentId, UUID riderId) {
        Payment payment = findOwned(paymentId, riderId);
        if (stripeGateway.enabled()) {
            throw new IllegalStateException("Simulated confirmation is only available without a live Stripe key");
        }
        int changed = repository.transition(
                paymentId,
                java.util.List.of(PaymentStatus.PENDING, PaymentStatus.REQUIRES_CONFIRMATION, PaymentStatus.FAILED),
                PaymentStatus.SUCCEEDED,
                Instant.now());
        Payment saved = repository.findById(paymentId).orElseThrow();
        if (changed == 0) {
            if (saved.getStatus() == PaymentStatus.SUCCEEDED) {
                return saved;
            }
            throw new IllegalStateException("Payment cannot be confirmed in state " + saved.getStatus());
        }
        publisher.publish(PaymentEvent.of(
                "PAYMENT_SUCCEEDED", saved.getId(), saved.getRideId(), saved.getRiderId(), saved.getDriverId(),
                saved.getAmount(), saved.getCurrency(), null));
        return saved;
    }

    @Transactional
    public Payment refreshFromGateway(UUID paymentId, UUID riderId) {
        Payment payment = findOwned(paymentId, riderId);
        if (!stripeGateway.enabled()) {
            throw new IllegalStateException("Status refresh is only available with a live Stripe key");
        }
        String intentId = payment.getStripePaymentIntentId();
        if (intentId == null || intentId.isBlank()) {
            throw new IllegalStateException("Payment has no Stripe intent yet");
        }
        return syncStatus(intentId, stripeGateway.retrieveStatus(intentId));
    }

    public Page<PaymentResponse> historyForRider(UUID riderId, Pageable pageable) {
        return repository.findByRiderIdOrderByCreatedAtDesc(riderId, pageable).map(PaymentResponse::from);
    }

    public Page<PaymentResponse> historyForDriver(UUID driverId, Pageable pageable) {
        return repository.findByDriverIdOrderByCreatedAtDesc(driverId, pageable).map(PaymentResponse::from);
    }

    public PaymentResponse getOwned(UUID paymentId, UUID userId) {
        return PaymentResponse.from(findOwned(paymentId, userId));
    }

    public ReceiptResponse receiptForRide(UUID rideId, UUID userId) {
        Payment payment = repository.findByRideId(rideId)
                .orElseThrow(() -> new PaymentNotFoundException("Payment not found for ride: " + rideId));
        if (!payment.getRiderId().equals(userId) && !userId.equals(payment.getDriverId())) {
            throw new PaymentNotFoundException("Payment not found for ride: " + rideId);
        }
        return ReceiptResponse.from(payment);
    }

    private Payment findOwned(UUID paymentId, UUID userId) {
        Payment payment = repository.findById(paymentId)
                .orElseThrow(() -> new PaymentNotFoundException("Payment not found: " + paymentId));
        if (!payment.getRiderId().equals(userId) && !userId.equals(payment.getDriverId())) {
            throw new PaymentNotFoundException("Payment not found: " + paymentId);
        }
        return payment;
    }
}
