package com.ridehailing.paymentservice.controller;

import com.ridehailing.contract.AdminCode;
import com.ridehailing.contract.ApiResponse;
import com.ridehailing.paymentservice.dto.*;
import com.ridehailing.paymentservice.service.AdminMoneyService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/payments/admin")
@RequiredArgsConstructor
public class AdminMoneyController {

    private final AdminMoneyService money;

    @GetMapping("/settings")
    public ResponseEntity<ApiResponse<MoneySettings>> settings() {
        return ResponseEntity.ok(ApiResponse.success(AdminCode.SETTINGS_VIEWED, "Settings", money.settings()));
    }

    @PutMapping("/settings/commission")
    public ResponseEntity<ApiResponse<MoneySettings>> commission(
            @AuthenticationPrincipal Jwt jwt,
            @RequestParam BigDecimal percent,
            @RequestParam(required = false) String reason
    ) {
        return ResponseEntity.ok(ApiResponse.success(AdminCode.SETTINGS_UPDATED, "Commission updated",
                money.updateCommission(percent, jwt, reason == null ? "Commission changed from the console" : reason)));
    }

    @PostMapping("/payments/{paymentId}/refund")
    public ResponseEntity<ApiResponse<PaymentResponse>> refund(
            @PathVariable UUID paymentId,
            @AuthenticationPrincipal Jwt jwt,
            @Valid @RequestBody RefundRequest request
    ) {
        return ResponseEntity.ok(ApiResponse.success(AdminCode.REFUND_ISSUED, "Payment refunded",
                money.refund(paymentId, jwt, request.reason())));
    }

    @GetMapping("/payouts")
    public ResponseEntity<ApiResponse<List<PayoutRow>>> payouts(
            @RequestParam String from,
            @RequestParam String to
    ) {
        return ResponseEntity.ok(ApiResponse.success(AdminCode.PAYOUTS_LISTED, "Payouts",
                money.payouts(Instant.parse(from), Instant.parse(to))));
    }

    @PostMapping("/payouts/{driverId}/mark-paid")
    public ResponseEntity<ApiResponse<PayoutRow>> markPaid(
            @PathVariable UUID driverId,
            @AuthenticationPrincipal Jwt jwt,
            @RequestParam String from,
            @RequestParam String to,
            @RequestParam(required = false) String reason
    ) {
        return ResponseEntity.ok(ApiResponse.success(AdminCode.PAYOUT_MARKED_PAID, "Payout marked paid",
                money.markPaid(driverId, Instant.parse(from), Instant.parse(to), jwt,
                        reason == null || reason.isBlank() ? "Payout marked paid from the console" : reason)));
    }

    @GetMapping("/audit")
    public ResponseEntity<ApiResponse<List<MoneyAuditRow>>> audit(
            @RequestParam(required = false) String targetId,
            @RequestParam(defaultValue = "100") int limit
    ) {
        return ResponseEntity.ok(ApiResponse.success(AdminCode.AUDIT_LISTED, "Audit", money.audit(targetId, limit)));
    }
}
