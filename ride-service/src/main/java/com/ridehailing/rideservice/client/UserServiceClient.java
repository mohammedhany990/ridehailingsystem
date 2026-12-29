package com.ridehailing.rideservice.client;

import com.ridehailing.rideservice.client.dto.UserApiResponse;
import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

@FeignClient(name = "user-service", url = "${feign.client.config.user-service.url}")
public interface UserServiceClient {

    @PutMapping("/api/internal/drivers/{userId}/start-ride")
    UserApiResponse<String> startRide(
            @RequestHeader("X-Internal-Token") String internalToken,
            @PathVariable("userId") UUID userId
    );

    @PutMapping("/api/internal/drivers/{userId}/finish-ride")
    UserApiResponse<String> finishRide(
            @RequestHeader("X-Internal-Token") String internalToken,
            @PathVariable("userId") UUID userId
    );

    @PutMapping("/api/internal/drivers/{userId}/release-ride")
    UserApiResponse<String> releaseRide(
            @RequestHeader("X-Internal-Token") String internalToken,
            @PathVariable("userId") UUID userId
    );

    @PostMapping("/api/internal/drivers/vehicle-types")
    UserApiResponse<java.util.Map<String, String>> vehicleTypes(
            @RequestHeader("X-Internal-Token") String internalToken,
            @RequestBody java.util.List<UUID> driverIds
    );

    @GetMapping("/api/internal/drivers/{userId}/card")
    UserApiResponse<com.ridehailing.rideservice.client.dto.DriverCardDto> driverCard(
            @RequestHeader("X-Internal-Token") String internalToken,
            @PathVariable("userId") UUID userId
    );
}
