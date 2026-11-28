package com.ridehailing.locationservice.controller;

import com.ridehailing.locationservice.common.ApiResponse;
import com.ridehailing.locationservice.dto.*;
import com.ridehailing.locationservice.service.LocationService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/location")
@RequiredArgsConstructor
@Tag(name = "Location", description = "Driver location management")
public class LocationController {

    private final LocationService locationService;

    @Operation(summary = "Update driver location")
    @PostMapping("/update")
    public ResponseEntity<ApiResponse<LocationResponse>> update(
            @AuthenticationPrincipal Jwt jwt,
            @Valid @RequestBody UpdateLocationRequest request) {
        requireSelf(jwt, request.getDriverId());
        return ResponseEntity.ok(locationService.updateLocation(request));
    }

    @Operation(summary = "Get current driver location")
    @GetMapping("/{driverId}")
    public ResponseEntity<ApiResponse<LocationResponse>> get(
            @PathVariable String driverId) {
        return ResponseEntity.ok(locationService.getLocation(driverId));
    }

    @Operation(summary = "Find nearby available drivers")
    @PostMapping("/nearby")
    public ResponseEntity<ApiResponse<List<NearbyDriversResponse>>> nearby(
            @Valid @RequestBody NearbyDriversRequest request) {
        return ResponseEntity.ok(locationService.findNearbyDrivers(request));
    }


    @Operation(summary = "Get location history for a driver (last 50 points)")
    @GetMapping("/{driverId}/history")
    public ResponseEntity<ApiResponse<List<LocationHistoryResponse>>> history(
            @AuthenticationPrincipal Jwt jwt,
            @PathVariable String driverId) {
        requireSelf(jwt, driverId);
        return ResponseEntity.ok(locationService.getHistory(driverId));
    }

    @Operation(summary = "Driver heartbeat (keep-alive)")
    @PostMapping("/heartbeat/{driverId}")
    public ResponseEntity<ApiResponse<Void>> heartbeat(@AuthenticationPrincipal Jwt jwt, @PathVariable String driverId) {
        requireSelf(jwt, driverId);
        return ResponseEntity.ok(locationService.heartbeat(driverId));
    }

    @Operation(summary = "Remove driver from location service")
    @DeleteMapping("/{driverId}")
    public ResponseEntity<ApiResponse<Void>> remove(@AuthenticationPrincipal Jwt jwt, @PathVariable String driverId) {
        requireSelf(jwt, driverId);
        return ResponseEntity.ok(locationService.removeDriverLocation(driverId));
    }

    static void requireSelf(Jwt jwt, String driverId) {
        String userId = jwt == null ? null : jwt.getClaimAsString("userId");
        if (userId == null || !userId.equals(driverId)) {
            throw new org.springframework.web.server.ResponseStatusException(
                    org.springframework.http.HttpStatus.FORBIDDEN, "You can only manage your own location");
        }
    }
}
