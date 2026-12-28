package com.ridehailing.paymentservice.controller;

import com.ridehailing.contract.ApiResponse;
import com.ridehailing.contract.PaymentCode;
import com.ridehailing.paymentservice.dto.earnings.EarningsSummaryResponse;
import com.ridehailing.paymentservice.dto.earnings.EarningsTripsResponse;
import com.ridehailing.paymentservice.service.EarningsService;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.UUID;

/**
 * The driver's earnings page: period totals with month and day breakdown, and the trips
 * those figures are made of. Both read the driver from the token, so a driver can only ever
 * ask for their own earnings.
 */
@RestController
@RequestMapping("/api/earnings")
@RequiredArgsConstructor
public class EarningsController {

    private final EarningsService earningsService;

    @GetMapping("/summary")
    public ResponseEntity<ApiResponse<EarningsSummaryResponse>> summary(
            @AuthenticationPrincipal Jwt jwt,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        UUID driverId = driverId(jwt);
        return ResponseEntity.ok(ApiResponse.success(
                PaymentCode.EARNINGS_SUMMARY_FETCHED,
                "Earnings summary retrieved",
                earningsService.summary(driverId, from, to)));
    }

    @GetMapping("/trips")
    public ResponseEntity<ApiResponse<EarningsTripsResponse>> trips(
            @AuthenticationPrincipal Jwt jwt,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        UUID driverId = driverId(jwt);
        return ResponseEntity.ok(ApiResponse.success(
                PaymentCode.EARNINGS_TRIPS_FETCHED,
                "Earnings trips retrieved",
                earningsService.trips(driverId, from, to, page, size)));
    }

    private static UUID driverId(Jwt jwt) {
        return UUID.fromString(jwt.getClaim("userId"));
    }
}
