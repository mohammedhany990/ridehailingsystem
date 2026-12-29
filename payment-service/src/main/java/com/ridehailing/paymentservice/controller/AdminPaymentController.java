package com.ridehailing.paymentservice.controller;

import com.ridehailing.contract.AdminCode;
import com.ridehailing.contract.ApiResponse;
import com.ridehailing.paymentservice.dto.PaymentResponse;
import com.ridehailing.paymentservice.entity.Payment;
import com.ridehailing.paymentservice.repository.PaymentRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@RestController
@RequestMapping("/api/payments/admin")
@RequiredArgsConstructor
public class AdminPaymentController {

    private final PaymentRepository paymentRepository;

    @GetMapping("/ride/{rideId}")
    public ResponseEntity<ApiResponse<PaymentResponse>> paymentForRide(@PathVariable UUID rideId) {
        Optional<Payment> payment = paymentRepository.findByRideId(rideId);
        return ResponseEntity.ok(ApiResponse.success(AdminCode.PAYMENTS_LISTED, "Payment fetched",
                payment.map(PaymentResponse::from).orElse(null)));
    }

    @GetMapping("/payments")
    public ResponseEntity<ApiResponse<List<PaymentResponse>>> payments(
            @RequestParam(required = false) UUID rideId,
            @RequestParam(required = false) UUID driverId,
            @RequestParam(required = false) String status
    ) {
        List<Payment> found;
        if (rideId != null) {
            found = paymentRepository.findByRideId(rideId).stream().toList();
        } else if (driverId != null) {
            found = paymentRepository.findByDriverIdOrderByCreatedAtDesc(driverId, PageRequest.of(0, 100)).getContent();
        } else {
            found = paymentRepository.findAll(PageRequest.of(0, 100,
                    Sort.by(Sort.Direction.DESC, "createdAt"))).getContent();
        }
        if (status != null && !status.isBlank()) {
            String wanted = status.trim().toUpperCase();
            found = found.stream().filter(p -> p.getStatus().name().equals(wanted)).toList();
        }
        return ResponseEntity.ok(ApiResponse.success(AdminCode.PAYMENTS_LISTED, "Payments listed",
                found.stream().map(PaymentResponse::from).toList()));
    }
}
