package com.ridehailing.userservice.controller;

import com.ridehailing.contract.ApiResponse;
import com.ridehailing.contract.UserCode;
import com.ridehailing.userservice.dto.DriverCardResponse;
import com.ridehailing.userservice.service.DriverAvailabilityService;
import com.ridehailing.userservice.service.DriverProfileService;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@RequiredArgsConstructor
@RestController
@RequestMapping("/api/internal/drivers")
public class InternalDriverController {

    private final DriverProfileService driverProfileService;
    private final DriverAvailabilityService driverAvailabilityService;

    @GetMapping("/{userId}/online-minutes")
    public ResponseEntity<ApiResponse<Map<String, Long>>> onlineMinutes(
            @PathVariable UUID userId,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return ResponseEntity.ok(ApiResponse.success(
                UserCode.DRIVER_ONLINE_MINUTES,
                "Driver online minutes",
                Map.of("minutes", driverAvailabilityService.onlineMinutes(userId, from, to))));
    }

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

    @GetMapping("/{userId}/card")
    public ResponseEntity<ApiResponse<DriverCardResponse>> driverCard(@PathVariable UUID userId) {
        return ResponseEntity.ok(driverProfileService.driverCard(userId));
    }

    @PostMapping("/vehicle-types")
    public ResponseEntity<ApiResponse<java.util.Map<String, String>>> vehicleTypes(@RequestBody List<UUID> driverIds) {
        return ResponseEntity.ok(ApiResponse.success(
                UserCode.VEHICLE_TYPES, "Vehicle types", driverProfileService.vehicleTypesFor(driverIds)));
    }

    @PostMapping("/release-stale")
    public ResponseEntity<ApiResponse<String>> releaseStaleRides(@RequestBody List<UUID> driverIds) {
        driverProfileService.releaseStaleRides(driverIds);
        return ResponseEntity.ok(ApiResponse.success(UserCode.DRIVERS_MARKED_OFFLINE, "Abandoned rides released", "OK"));
    }

    @PostMapping("/mark-offline")
    public ResponseEntity<ApiResponse<String>> markDriversOffline(@RequestBody List<UUID> driverIds) {
        driverProfileService.markDriversOffline(driverIds);
        return ResponseEntity.ok(ApiResponse.success(UserCode.DRIVERS_MARKED_OFFLINE, "Drivers marked offline", "OK"));
    }
}
