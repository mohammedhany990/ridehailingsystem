package com.ridehailing.rideservice.service;

import com.ridehailing.rideservice.client.AuthServiceClient;
import com.ridehailing.rideservice.client.MapClient;
import com.ridehailing.rideservice.client.UserServiceClient;
import com.ridehailing.rideservice.client.dto.RouteRequest;
import com.ridehailing.rideservice.client.dto.RouteResponse;
import com.ridehailing.rideservice.exception.ServiceUnavailableException;
import io.github.resilience4j.circuitbreaker.annotation.CircuitBreaker;
import io.github.resilience4j.retry.annotation.Retry;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class RideRemoteService {

    private final MapClient mapClient;
    private final UserServiceClient userServiceClient;
    private final AuthServiceClient authServiceClient;

    @org.springframework.beans.factory.annotation.Value("${app.internal-token:}")
    private String internalToken;

    @Retry(name = "map")
    @CircuitBreaker(name = "map", fallbackMethod = "routeFallback")
    public RouteResponse getRoute(RouteRequest request) {
        com.ridehailing.contract.ApiResponse<RouteResponse> response = mapClient.route(request);
        if (response == null || !response.isSuccess() || response.getData() == null) {
            throw new IllegalStateException("Route service returned no route");
        }
        return response.getData();
    }

    @Retry(name = "user")
    @CircuitBreaker(name = "user", fallbackMethod = "finishRideFallback")
    public void finishDriverRide(UUID driverId) {
        userServiceClient.finishRide(internalToken, driverId);
    }
    @Retry(name = "user")
    @CircuitBreaker(name = "user", fallbackMethod = "releaseDriverFallback")
    public void releaseDriver(UUID driverId) {
        userServiceClient.releaseRide(internalToken, driverId);
    }

    public void releaseDriverFallback(UUID driverId, Exception ex) {
        log.error("User Service unavailable while releasing driver {}: {}", driverId, ex.getMessage());
        throw new ServiceUnavailableException("Unable to update driver status. Please try again.");
    }

    @Retry(name = "user")
    @CircuitBreaker(name = "user", fallbackMethod = "startRideFallback")
    public void startDriverRide(UUID driverId) {
        userServiceClient.startRide(internalToken, driverId);
    }



    @Retry(name = "user")
    @CircuitBreaker(name = "user", fallbackMethod = "driverCardFallback")
    public com.ridehailing.rideservice.client.dto.DriverCardDto driverCard(UUID driverId) {
        var response = userServiceClient.driverCard(internalToken, driverId);
        return response == null ? null : response.getData();
    }

    public com.ridehailing.rideservice.client.dto.DriverCardDto driverCardFallback(UUID driverId, Exception ex) {
        log.warn("User Service unavailable while reading driver card {}: {}", driverId, ex.getMessage());
        return null;
    }

    @Retry(name = "user")
    @CircuitBreaker(name = "user", fallbackMethod = "userCardFallback")
    public com.ridehailing.rideservice.client.dto.UserCardDto userCard(UUID userId) {
        var response = authServiceClient.userCard(internalToken, userId);
        return response == null ? null : response.getData();
    }

    public com.ridehailing.rideservice.client.dto.UserCardDto userCardFallback(UUID userId, Exception ex) {
        log.warn("Auth Service unavailable while reading user card {}: {}", userId, ex.getMessage());
        return null;
    }

    @Retry(name = "user")
    @CircuitBreaker(name = "user", fallbackMethod = "vehicleTypesFallback")
    public java.util.Map<UUID, String> driverVehicleTypes(java.util.List<UUID> driverIds) {
        var response = userServiceClient.vehicleTypes(internalToken, driverIds);
        java.util.Map<UUID, String> out = new java.util.HashMap<>();
        if (response != null && response.getData() != null) {
            response.getData().forEach((k, v) -> out.put(UUID.fromString(k), v));
        }
        return out;
    }

    public java.util.Map<UUID, String> vehicleTypesFallback(java.util.List<UUID> driverIds, Exception ex) {
        log.error("User Service unavailable while reading vehicle types: {}", ex.getMessage());
        throw new ServiceUnavailableException("Unable to match drivers right now. Please try again.");
    }

    public RouteResponse routeFallback(RouteRequest request, Exception ex) {
        log.error("Map Service unavailable: {}", ex.getMessage());
        throw new ServiceUnavailableException(
                "Map service is currently unavailable."
        );
    }

    public void finishRideFallback(
                                   UUID driverId,
                                   Exception ex) {

        log.error("User Service unavailable: {}", ex.getMessage());

        throw new ServiceUnavailableException(
                "Unable to update driver status."
        );
    }

    public void startRideFallback(
            UUID driverId,
            Exception ex
    ) {
        log.error("User Service unavailable while starting ride: {}", ex.getMessage());

        throw new ServiceUnavailableException(
                "Unable to update driver status. Please try again."
        );
    }

}