package com.ridehailing.rideservice.controller;


import com.ridehailing.contract.ApiResponse;
import com.ridehailing.contract.RideCode;
import com.ridehailing.rideservice.dto.*;
import com.ridehailing.rideservice.service.RideService;
import com.ridehailing.rideservice.utils.JwtUtils;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/rides")
@RequiredArgsConstructor
public class RideController {

    private final RideService rideService;
    private final JwtUtils jwtUtils;


    @PostMapping("/request")
    public ResponseEntity<ApiResponse<RideResponse>> requestRide(
            @AuthenticationPrincipal Jwt jwt,
            @Valid @RequestBody RideRequest request,
            @RequestHeader("Authorization") String bearerToken
    ) {
        UUID riderId = jwtUtils.getUserId(jwt);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(rideService.requestRide(riderId, request, bearerToken));
    }


    @PutMapping("/{rideId}/accept")
    public ResponseEntity<ApiResponse<RideResponse>> acceptRide(
            @PathVariable UUID rideId,
            @AuthenticationPrincipal Jwt jwt,
            @Valid @RequestBody AcceptRideRequest request
    ) {
        return ResponseEntity.ok(rideService.acceptRide(rideId, jwtUtils.getUserId(jwt), request));
    }


    @PutMapping("/{rideId}/decline")
    public ResponseEntity<ApiResponse<String>> declineRide(
            @PathVariable UUID rideId,
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader("Authorization") String bearerToken
    ) {
        return ResponseEntity.ok(rideService.declineRide(rideId, jwtUtils.getUserId(jwt), bearerToken));
    }

    @PutMapping("/{rideId}/start")
    public ResponseEntity<ApiResponse<RideResponse>> startRide(
            @PathVariable UUID rideId,
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader("Authorization") String bearerToken
    ) {
        return ResponseEntity.ok(rideService.startRide(rideId, jwtUtils.getUserId(jwt), bearerToken));
    }


    @PutMapping("/{rideId}/complete")
    public ResponseEntity<ApiResponse<RideResponse>> completeRide(
            @PathVariable UUID rideId,
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader("Authorization") String bearerToken
    ) {
        return ResponseEntity.ok(rideService.completeRide(rideId, jwtUtils.getUserId(jwt), bearerToken));
    }


    @PutMapping("/{rideId}/end-early")
    public ResponseEntity<ApiResponse<RideResponse>> endEarly(
            @PathVariable UUID rideId,
            @AuthenticationPrincipal Jwt jwt,
            @RequestBody(required = false) EndEarlyRequest request
    ) {
        return ResponseEntity.ok(rideService.endEarly(rideId, jwtUtils.getUserId(jwt), request));
    }

    @PutMapping("/{rideId}/cancel")
    public ResponseEntity<ApiResponse<RideResponse>> cancelRide(
            @PathVariable UUID rideId,
            @AuthenticationPrincipal Jwt jwt,
            @Valid @RequestBody CancelRideRequest request
    ) {
        return ResponseEntity.ok(rideService.cancelRide(rideId, jwtUtils.getUserId(jwt), request));
    }


    @GetMapping("/{rideId}")
    public ResponseEntity<ApiResponse<RideResponse>> getRide(
            @PathVariable UUID rideId,
            @AuthenticationPrincipal Jwt jwt
    ) {
        return ResponseEntity
                .ok(rideService.getRide(rideId, jwtUtils.getUserId(jwt)));
    }


    @GetMapping("/{rideId}/driver")
    public ResponseEntity<ApiResponse<RideDriverCardResponse>> getDriverCard(
            @PathVariable UUID rideId,
            @AuthenticationPrincipal Jwt jwt
    ) {
        return ResponseEntity.ok(rideService.getDriverCard(rideId, jwtUtils.getUserId(jwt)));
    }

    @GetMapping("/rider/history")    public ResponseEntity<ApiResponse<List<RideResponse>>> getRiderHistory(
            @AuthenticationPrincipal Jwt jwt
    ) {
        UUID riderId = jwtUtils.getUserId(jwt);
        return ResponseEntity.ok(rideService.getRiderHistory(riderId));
    }


    @GetMapping("/driver/{driverId}/history")
    public ResponseEntity<ApiResponse<List<RideResponse>>> getDriverHistory(
            @PathVariable UUID driverId,
            @AuthenticationPrincipal Jwt jwt
    ) {
        if (!driverId.equals(jwtUtils.getUserId(jwt))) {
            throw new com.ridehailing.rideservice.exception.ForbiddenRideAccessException("Not your history");
        }
        return ResponseEntity.ok(rideService.getDriverHistory(driverId));
    }


    @PostMapping("/driver/me/release")
    public ResponseEntity<ApiResponse<String>> releaseDriver(@AuthenticationPrincipal Jwt jwt) {
        return ResponseEntity.ok(rideService.releaseDriverIfIdle(jwtUtils.getUserId(jwt)));
    }

    @GetMapping("/driver/{driverId}/pending")
    public ResponseEntity<ApiResponse<List<RideResponse>>> getPendingForDriver(
            @PathVariable UUID driverId,
            @AuthenticationPrincipal Jwt jwt
    ) {
        if (!driverId.equals(jwtUtils.getUserId(jwt))) {
            throw new com.ridehailing.rideservice.exception.ForbiddenRideAccessException("Not your offers");
        }
        return ResponseEntity.ok(rideService.getPendingForDriver(driverId));
    }
}
