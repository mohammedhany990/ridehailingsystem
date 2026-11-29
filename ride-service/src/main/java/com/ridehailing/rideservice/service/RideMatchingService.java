package com.ridehailing.rideservice.service;

import com.ridehailing.rideservice.client.LocationServiceClient;
import com.ridehailing.rideservice.client.dto.LocationApiResponse;
import com.ridehailing.rideservice.client.dto.NearbyDriversRequest;
import com.ridehailing.rideservice.client.dto.NearbyDriversResponse;
import com.ridehailing.rideservice.exception.NoAvailableDriverException;
import io.github.resilience4j.bulkhead.annotation.Bulkhead;
import io.github.resilience4j.circuitbreaker.annotation.CircuitBreaker;
import io.github.resilience4j.retry.annotation.Retry;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class RideMatchingService {

    private static final int CANDIDATE_POOL = 100;

    private final LocationServiceClient locationServiceClient;
    private final RideRemoteService rideRemoteService;

    @Retry(name = "location")
    @CircuitBreaker(name = "location", fallbackMethod = "locationFallback")
    @Bulkhead(name = "location")
    public List<UUID> findNearbyDrivers(
            double pickupLat,
            double pickupLng,
            double radiusKm,
            String bearerToken,
            int limit,
            String vehicleType
    ) {

        if (radiusKm <= 0) {
            throw new IllegalArgumentException("Search radius must be greater than zero.");
        }

        NearbyDriversRequest request = NearbyDriversRequest.builder()
                .latitude(pickupLat)
                .longitude(pickupLng)
                .radiusKm(radiusKm)
                .limit(CANDIDATE_POOL)
                .includeDistance(true)
                .build();

        LocationApiResponse<List<NearbyDriversResponse>> response =
                locationServiceClient.getNearbyDrivers(bearerToken, request);

        if (response == null
                || !response.isSuccess()
                || response.getData() == null
                || response.getData().isEmpty()) {

            log.warn(
                    "No available drivers found within {} km of ({}, {})",
                    radiusKm,
                    pickupLat,
                    pickupLng
            );

            throw new NoAvailableDriverException(
                    "No available drivers found in your area. Please try again shortly."
            );
        }

        List<UUID> driverIds = response.getData().stream()
                .filter(d -> d.getDriverId() != null && !d.getDriverId().isBlank())
                .map(d -> UUID.fromString(d.getDriverId()))
                .distinct()
                .toList();

        if (driverIds.isEmpty()) {
            throw new NoAvailableDriverException("Invalid drivers returned from Location Service.");
        }

        java.util.Map<UUID, String> types = rideRemoteService.driverVehicleTypes(driverIds);
        driverIds = driverIds.stream()
                .filter(id -> vehicleType.equalsIgnoreCase(types.get(id)))
                .limit(limit)
                .toList();

        if (driverIds.isEmpty()) {
            throw new NoAvailableDriverException(
                    "No available " + vehicleType + " drivers found in your area. Please try another vehicle type or try again shortly."
            );
        }

        log.info(
                "Dispatch candidates near ({}, {}): {} driver(s), closest {} km away.",
                pickupLat,
                pickupLng,
                driverIds.size(),
                response.getData().get(0).getDistanceKm()
        );

        return driverIds;
    }

    public List<UUID> locationFallback(
            double pickupLat,
            double pickupLng,
            double radiusKm,
            String bearerToken,
            int limit,
            String vehicleType,
            Exception ex
    ) {
        if (ex instanceof NoAvailableDriverException noDriver) {
            throw noDriver;
        }
        log.error(
                "Location Service unavailable while searching for nearby drivers. Cause: {}",
                ex.getMessage(),
                ex
        );

        throw new NoAvailableDriverException(
                "Unable to find nearby drivers at the moment. Please try again later."
        );
    }
}
