package com.ridehailing.rideservice.controller;

import com.ridehailing.contract.ApiResponse;
import com.ridehailing.rideservice.dto.BreadcrumbRequest;
import com.ridehailing.rideservice.dto.TrailResponse;
import com.ridehailing.rideservice.service.TripTrailService;
import com.ridehailing.rideservice.utils.JwtUtils;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

@RestController
@RequestMapping("/api/rides")
@RequiredArgsConstructor
@Tag(name = "Trip Tracking", description = "Trip breadcrumbs, trail and replay")
public class TripController {

    private final TripTrailService tripTrailService;
    private final JwtUtils jwtUtils;

    @PostMapping("/{rideId}/breadcrumbs")
    @Operation(summary = "Record a GPS breadcrumb for an active ride")
    public ResponseEntity<ApiResponse<Void>> addBreadcrumb(
            @PathVariable UUID rideId,
            @AuthenticationPrincipal Jwt jwt,
            @Valid @RequestBody BreadcrumbRequest request) {
        return ResponseEntity.ok(tripTrailService.addBreadcrumb(rideId, jwtUtils.getUserId(jwt), request));
    }

    @GetMapping("/{rideId}/trail")
    @Operation(summary = "Get the recorded breadcrumb trail for a ride")
    public ResponseEntity<ApiResponse<TrailResponse>> getTrail(
            @PathVariable UUID rideId,
            @AuthenticationPrincipal Jwt jwt) {
        return ResponseEntity.ok(tripTrailService.getTrail(rideId, jwtUtils.getUserId(jwt)));
    }
}
