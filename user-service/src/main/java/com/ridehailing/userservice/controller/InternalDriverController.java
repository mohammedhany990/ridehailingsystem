package com.ridehailing.userservice.controller;

import com.ridehailing.userservice.common.ApiResponse;
import com.ridehailing.userservice.service.DriverProfileService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RequiredArgsConstructor
@RestController
@RequestMapping("/api/internal/drivers")
public class InternalDriverController {

    private final DriverProfileService driverProfileService;

    @PutMapping("/{userId}/start-ride")
    public ResponseEntity<ApiResponse<String>> startRideForDriver(@PathVariable UUID userId) {
        return ResponseEntity.ok(driverProfileService.startRide(userId));
    }

    @PutMapping("/{userId}/finish-ride")
    public ResponseEntity<ApiResponse<String>> finishRideForDriver(@PathVariable UUID userId) {
        return ResponseEntity.ok(driverProfileService.finishRide(userId));
    }

    @PutMapping("/{userId}/release-ride")
    public ResponseEntity<ApiResponse<String>> releaseRideForDriver(@PathVariable UUID userId) {
        return ResponseEntity.ok(driverProfileService.releaseRide(userId));
    }

    @PutMapping("/{userId}/rating")
    public ResponseEntity<ApiResponse<String>> applyRating(@PathVariable UUID userId,
                                                           @RequestBody com.ridehailing.userservice.dto.InternalRatingUpdateRequest request) {
        return ResponseEntity.ok(driverProfileService.applyRating(userId, request));
    }

    @PostMapping("/vehicle-types")
    public ResponseEntity<ApiResponse<java.util.Map<String, String>>> vehicleTypes(@RequestBody List<UUID> driverIds) {
        return ResponseEntity.ok(ApiResponse.<java.util.Map<String, String>>builder()
                .success(true)
                .message("Vehicle types")
                .data(driverProfileService.vehicleTypesFor(driverIds))
                .build());
    }

    @PostMapping("/mark-offline")
    public ResponseEntity<ApiResponse<String>> markDriversOffline(@RequestBody List<UUID> driverIds) {
        driverProfileService.markDriversOffline(driverIds);
        return ResponseEntity.ok(ApiResponse.<String>builder()
                .success(true)
                .message("Drivers marked offline")
                .data("OK")
                .build());
    }
}
