package com.ridehailing.paymentservice.service;

import com.ridehailing.paymentservice.dto.*;
import com.ridehailing.paymentservice.entity.*;
import com.ridehailing.paymentservice.repository.*;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.util.*;

@Slf4j
@Service
@RequiredArgsConstructor
public class AdminMoneyService {

    private static final String COMMISSION_KEY = "commission_percent";
    private static final BigDecimal DEFAULT_COMMISSION = new BigDecimal("20");

    private final AppSettingRepository settings;
    private final PaymentRepository payments;
    private final DriverPayoutRepository payouts;
    private final AdminAuditRepository audit;
    private final StripeGateway stripeGateway;

    @Transactional(readOnly = true)
    public MoneySettings settings() {
        return new MoneySettings(commissionPercent());
    }

    @Transactional
    public MoneySettings updateCommission(BigDecimal percent, Jwt jwt, String reason) {
        if (percent == null || percent.signum() < 0 || percent.compareTo(new BigDecimal("90")) > 0) {
            throw new IllegalArgumentException("Commission must be between 0 and 90 percent");
        }
        BigDecimal previous = commissionPercent();
        AppSetting setting = settings.findById(COMMISSION_KEY)
                .orElseGet(() -> new AppSetting(COMMISSION_KEY, percent.toPlainString(), Instant.now()));
        setting.setValue(percent.stripTrailingZeros().toPlainString());
        setting.setUpdatedAt(Instant.now());
        settings.save(setting);
        record(jwt, "COMMISSION_UPDATED", "SETTING", COMMISSION_KEY, reason,
                "from=" + previous.stripTrailingZeros().toPlainString() + "; to=" + setting.getValue());
        return new MoneySettings(commissionPercent());
    }

    @Transactional
    public PaymentResponse refund(UUID paymentId, Jwt jwt, String reason) {
        Payment payment = payments.findById(paymentId)
                .orElseThrow(() -> new IllegalStateException("Payment not found"));
        if (payment.getStatus() != PaymentStatus.SUCCEEDED) {
            throw new IllegalStateException("Only a succeeded payment can be refunded. This one is " + payment.getStatus());
        }
        String refundId = stripeGateway.refund(
                payment.getStripePaymentIntentId(), payment.getAmount(), "refund-" + payment.getId());
        List<PaymentStatus> from = Arrays.stream(PaymentStatus.values())
                .filter(status -> status != PaymentStatus.REFUNDED)
                .toList();
        payments.transition(payment.getId(), from, PaymentStatus.REFUNDED, Instant.now());
        Payment saved = payments.findById(payment.getId()).orElseThrow();
        record(jwt, "PAYMENT_REFUNDED", "PAYMENT", saved.getId().toString(), reason,
                "refund=" + refundId + "; amount=" + saved.getAmount() + " " + saved.getCurrency());
        return PaymentResponse.from(saved);
    }

    @Transactional(readOnly = true)
    public List<PayoutRow> payouts(Instant from, Instant to) {
        BigDecimal percent = commissionPercent();
        Map<UUID, List<Payment>> byDriver = new LinkedHashMap<>();
        for (Payment payment : payments.findByStatusAndCreatedAtGreaterThanEqualAndCreatedAtLessThan(
                PaymentStatus.SUCCEEDED, from, to)) {
            if (payment.getDriverId() == null) {
                continue;
            }
            byDriver.computeIfAbsent(payment.getDriverId(), key -> new ArrayList<>()).add(payment);
        }
        Map<UUID, DriverPayout> settled = new HashMap<>();
        for (DriverPayout payout : payouts.findByPeriodStartAndPeriodEnd(from, to)) {
            settled.put(payout.getDriverId(), payout);
        }
        List<PayoutRow> rows = new ArrayList<>();
        for (Map.Entry<UUID, List<Payment>> entry : byDriver.entrySet()) {
            BigDecimal gross = entry.getValue().stream()
                    .map(Payment::getAmount)
                    .reduce(BigDecimal.ZERO, BigDecimal::add);
            BigDecimal commission = gross.multiply(percent).divide(new BigDecimal("100"), 2, RoundingMode.HALF_UP);
            DriverPayout payout = settled.get(entry.getKey());
            rows.add(new PayoutRow(
                    entry.getKey(),
                    entry.getValue().size(),
                    gross,
                    commission,
                    gross.subtract(commission),
                    entry.getValue().get(0).getCurrency(),
                    payout != null,
                    payout == null ? null : payout.getId(),
                    payout == null ? null : payout.getMarkedByEmail(),
                    payout == null ? null : payout.getMarkedAt()
            ));
        }
        rows.sort(Comparator.comparing(PayoutRow::netAmount).reversed());
        return rows;
    }

    @Transactional
    public PayoutRow markPaid(UUID driverId, Instant from, Instant to, Jwt jwt, String reason) {
        PayoutRow row = payouts(from, to).stream()
                .filter(candidate -> candidate.driverId().equals(driverId))
                .findFirst()
                .orElseThrow(() -> new IllegalStateException("This driver has no paid rides in that period"));
        if (row.paid()) {
            throw new IllegalStateException("This payout was already marked paid");
        }
        DriverPayout payout = DriverPayout.builder()
                .id(UUID.randomUUID())
                .driverId(driverId)
                .periodStart(from)
                .periodEnd(to)
                .grossAmount(row.grossAmount())
                .commissionAmount(row.commissionAmount())
                .netAmount(row.netAmount())
                .rideCount(row.rideCount())
                .currency(row.currency())
                .markedBy(UUID.fromString(jwt.getClaimAsString("userId")))
                .markedByEmail(jwt.getSubject() == null ? "" : jwt.getSubject())
                .markedAt(Instant.now())
                .build();
        payouts.save(payout);
        record(jwt, "PAYOUT_MARKED_PAID", "DRIVER", driverId.toString(), reason,
                "net=" + row.netAmount() + " " + row.currency() + "; rides=" + row.rideCount());
        return new PayoutRow(row.driverId(), row.rideCount(), row.grossAmount(), row.commissionAmount(),
                row.netAmount(), row.currency(), true, payout.getId(), payout.getMarkedByEmail(), payout.getMarkedAt());
    }

    @Transactional(readOnly = true)
    public List<MoneyAuditRow> audit(String targetId, int limit) {
        List<AdminAuditEntry> entries = audit.findAll((root, query, cb) -> targetId == null || targetId.isBlank()
                        ? cb.conjunction()
                        : cb.equal(root.get("targetId"), targetId),
                org.springframework.data.domain.PageRequest.of(0, Math.min(Math.max(limit, 1), 200),
                        org.springframework.data.domain.Sort.by(
                                org.springframework.data.domain.Sort.Direction.DESC, "createdAt")))
                .getContent();
        return entries.stream().map(AdminMoneyService::toRow).toList();
    }

    private BigDecimal commissionPercent() {
        return settings.findById(COMMISSION_KEY)
                .map(setting -> new BigDecimal(setting.getValue()))
                .orElse(DEFAULT_COMMISSION);
    }

    private void record(Jwt jwt, String action, String targetType, String targetId, String reason, String details) {
        audit.save(AdminAuditEntry.builder()
                .actorId(UUID.fromString(jwt.getClaimAsString("userId")))
                .actorEmail(jwt.getSubject() == null ? "" : jwt.getSubject())
                .actorRole(jwt.getClaimAsString("role") == null ? "ADMIN" : jwt.getClaimAsString("role"))
                .action(action)
                .targetType(targetType)
                .targetId(targetId)
                .reason(reason == null ? "" : reason.trim())
                .details(details)
                .createdAt(Instant.now())
                .build());
    }

    private static MoneyAuditRow toRow(AdminAuditEntry entry) {
        return new MoneyAuditRow(entry.getId(), entry.getActorId(), entry.getActorEmail(), entry.getActorRole(),
                entry.getAction(), entry.getTargetType(), entry.getTargetId(), entry.getReason(),
                entry.getDetails(), entry.getCreatedAt());
    }
}
