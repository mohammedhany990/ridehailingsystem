package com.ridehailing.paymentservice.controller;

import com.ridehailing.contract.ApiResponse;
import com.ridehailing.contract.PaymentCode;
import com.ridehailing.paymentservice.dto.ChargeResponse;
import com.ridehailing.paymentservice.dto.PaymentConfigResponse;
import com.ridehailing.paymentservice.dto.PaymentResponse;
import com.ridehailing.paymentservice.dto.ReceiptResponse;
import com.ridehailing.paymentservice.service.PaymentService;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
@RequestMapping("/api/payments")
@RequiredArgsConstructor
public class PaymentController {

    private final PaymentService paymentService;
    private final com.ridehailing.paymentservice.repository.DriverEarningsDailyRepository earningsDailyRepository;

    @GetMapping("/earnings/me/daily")
    public ResponseEntity<ApiResponse<java.util.List<com.ridehailing.paymentservice.entity.DriverEarningsDaily>>> myDailyEarnings(
            @AuthenticationPrincipal Jwt jwt
    ) {
        UUID driverId = UUID.fromString(jwt.getClaim("userId"));
        java.util.List<com.ridehailing.paymentservice.entity.DriverEarningsDaily> rows =
                new java.util.ArrayList<>(earningsDailyRepository.findByDriverIdOrderByEarningDateDesc(driverId));
        paymentService.earningsToday(driverId).ifPresent(today -> {
            rows.removeIf(r -> today.getEarningDate().equals(r.getEarningDate()));
            rows.add(0, today);
        });
        return ResponseEntity.ok(ApiResponse.success(PaymentCode.DAILY_EARNINGS_FETCHED, "Daily earnings fetched", rows));
    }

    @GetMapping("/me")
    public ResponseEntity<ApiResponse<Page<PaymentResponse>>> myPayments(
            @AuthenticationPrincipal Jwt jwt,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        UUID userId = UUID.fromString(jwt.getClaim("userId"));
        return ResponseEntity.ok(ApiResponse.success(
                PaymentCode.PAYMENTS_RETRIEVED,
                "Payments retrieved",
                paymentService.historyForRider(userId, PageRequest.of(page, size))));
    }

    @GetMapping("/me/unsettled")
    public ResponseEntity<ApiResponse<java.util.List<PaymentResponse>>> unsettledPayments(
            @AuthenticationPrincipal Jwt jwt) {
        UUID userId = UUID.fromString(jwt.getClaim("userId"));
        return ResponseEntity.ok(ApiResponse.success(
                PaymentCode.UNSETTLED_RETRIEVED,
                "Unsettled payments retrieved",
                paymentService.unsettledForRider(userId)));
    }

    @GetMapping("/driver/me")
    public ResponseEntity<ApiResponse<Page<PaymentResponse>>> driverPayments(
            @AuthenticationPrincipal Jwt jwt,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        UUID userId = UUID.fromString(jwt.getClaim("userId"));
        return ResponseEntity.ok(ApiResponse.success(
                PaymentCode.DRIVER_PAYMENTS_RETRIEVED,
                "Driver payments retrieved",
                paymentService.historyForDriver(userId, PageRequest.of(page, size))));
    }

    @GetMapping("/ride/{rideId}/receipt")
    public ResponseEntity<ApiResponse<ReceiptResponse>> rideReceipt(
            @PathVariable UUID rideId,
            @AuthenticationPrincipal Jwt jwt) {
        UUID userId = UUID.fromString(jwt.getClaim("userId"));
        return ResponseEntity.ok(ApiResponse.success(
                PaymentCode.RECEIPT_RETRIEVED,
                "Receipt retrieved",
                paymentService.receiptForRide(rideId, userId)));
    }

    @GetMapping("/{id}")
    public ResponseEntity<ApiResponse<PaymentResponse>> getPayment(
            @PathVariable UUID id,
            @AuthenticationPrincipal Jwt jwt) {
        UUID userId = UUID.fromString(jwt.getClaim("userId"));
        return ResponseEntity.ok(ApiResponse.success(PaymentCode.PAYMENT_RETRIEVED, "Payment retrieved", paymentService.getOwned(id, userId)));
    }

    @PostMapping("/{id}/charge")
    public ResponseEntity<ApiResponse<ChargeResponse>> charge(
            @PathVariable UUID id,
            @AuthenticationPrincipal Jwt jwt) {
        UUID userId = UUID.fromString(jwt.getClaim("userId"));
        PaymentService.ChargeResult result = paymentService.initiateCharge(id, userId);
        return ResponseEntity.ok(ApiResponse.success(
                PaymentCode.CHARGE_INITIATED,
                "Charge initiated",
                ChargeResponse.from(result.payment(), result.clientSecret(), result.liveGateway())));
    }

    @GetMapping("/config")
    public ResponseEntity<ApiResponse<PaymentConfigResponse>> config() {
        return ResponseEntity.ok(ApiResponse.success(
                PaymentCode.CONFIGURATION,
                "Payment configuration",
                new PaymentConfigResponse(paymentService.liveGateway() ? "stripe" : "simulated",
                        paymentService.publishableKey())));
    }

    @PostMapping("/{id}/refresh-status")
    public ResponseEntity<ApiResponse<PaymentResponse>> refreshStatus(
            @PathVariable UUID id,
            @AuthenticationPrincipal Jwt jwt) {
        UUID userId = UUID.fromString(jwt.getClaim("userId"));
        return ResponseEntity.ok(ApiResponse.success(
                PaymentCode.STATUS_REFRESHED,
                "Payment status refreshed",
                PaymentResponse.from(paymentService.refreshFromGateway(id, userId))));
    }

    @PostMapping("/{id}/confirm-simulated")
    public ResponseEntity<ApiResponse<PaymentResponse>> confirmSimulated(
            @PathVariable UUID id,
            @AuthenticationPrincipal Jwt jwt) {
        UUID userId = UUID.fromString(jwt.getClaim("userId"));
        return ResponseEntity.ok(ApiResponse.success(
                PaymentCode.CONFIRMED,
                "Payment confirmed (simulated)",
                PaymentResponse.from(paymentService.confirmSimulated(id, userId))));
    }
}
