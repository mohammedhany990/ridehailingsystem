package com.ridehailing.rideservice.controller;

import com.ridehailing.contract.AdminCode;
import com.ridehailing.contract.ApiResponse;
import com.ridehailing.rideservice.dto.*;
import com.ridehailing.rideservice.service.AdminRideService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

@RestController
@RequestMapping("/api/rides/admin")
@RequiredArgsConstructor
public class AdminRideController {

    private final AdminRideService adminRideService;

    @GetMapping("/rides")
    public ResponseEntity<ApiResponse<AdminPage<AdminRideRow>>> rides(
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String from,
            @RequestParam(required = false) String to,
            @RequestParam(required = false) UUID driverId,
            @RequestParam(required = false) UUID riderId,
            @RequestParam(required = false) String q,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size
    ) {
        AdminPage<AdminRideRow> result = adminRideService.list(status, from, to, driverId, riderId, q, page, size);
        return ResponseEntity.ok(ApiResponse.success(AdminCode.RIDES_LISTED, "Rides listed", result));
    }

    @GetMapping("/rides/{rideId}")
    public ResponseEntity<ApiResponse<AdminRideDetail>> ride(@PathVariable UUID rideId) {
        return ResponseEntity.ok(ApiResponse.success(AdminCode.RIDE_VIEWED, "Ride fetched", adminRideService.detail(rideId)));
    }

    @PostMapping("/rides/{rideId}/force-complete")
    public ResponseEntity<ApiResponse<AdminActionOutcome>> forceComplete(
            @PathVariable UUID rideId,
            @AuthenticationPrincipal Jwt jwt,
            @Valid @RequestBody AdminActionRequest request
    ) {
        return ResponseEntity.ok(ApiResponse.success(AdminCode.RIDE_FORCE_COMPLETED, "Ride force-completed",
                adminRideService.forceComplete(rideId, jwt, request.reason())));
    }

    @PostMapping("/rides/{rideId}/force-cancel")
    public ResponseEntity<ApiResponse<AdminActionOutcome>> forceCancel(
            @PathVariable UUID rideId,
            @AuthenticationPrincipal Jwt jwt,
            @Valid @RequestBody AdminActionRequest request
    ) {
        return ResponseEntity.ok(ApiResponse.success(AdminCode.RIDE_FORCE_CANCELLED, "Ride force-cancelled",
                adminRideService.forceCancel(rideId, jwt, request.reason())));
    }

    @PostMapping("/drivers/{driverId}/release")
    public ResponseEntity<ApiResponse<AdminActionOutcome>> releaseDriver(
            @PathVariable UUID driverId,
            @AuthenticationPrincipal Jwt jwt,
            @Valid @RequestBody AdminActionRequest request
    ) {
        return ResponseEntity.ok(ApiResponse.success(AdminCode.DRIVER_RELEASED, "Driver released",
                adminRideService.releaseDriver(driverId, jwt, request.reason())));
    }

    @GetMapping("/audit")
    public ResponseEntity<ApiResponse<AdminPage<AdminAuditRow>>> audit(
            @RequestParam(required = false) String action,
            @RequestParam(required = false) String targetType,
            @RequestParam(required = false) String targetId,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "50") int size
    ) {
        return ResponseEntity.ok(ApiResponse.success(AdminCode.AUDIT_LISTED, "Audit listed",
                adminRideService.audit(action, targetType, targetId, page, size)));
    }
}
