package com.ridehailing.rideservice.service;

import com.ridehailing.rideservice.client.AuthServiceClient;
import com.ridehailing.rideservice.client.dto.InternalUserDto;
import com.ridehailing.rideservice.client.dto.UserApiResponse;
import com.ridehailing.rideservice.dto.RideResponse;
import com.ridehailing.rideservice.entity.Ride;
import com.ridehailing.rideservice.entity.RideStatus;
import com.ridehailing.rideservice.repository.RideRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.time.temporal.ChronoUnit;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class RideOfferDetailsService {

    private final AuthServiceClient authServiceClient;
    private final RideRepository rideRepository;

    @Value("${app.jobs.stale-ride-timeout-minutes:5}")
    private long offerLifetimeMinutes;

    @Value("${app.internal-token:}")
    private String internalToken;

    public RideResponse withOfferDetails(Ride ride, RideResponse response) {
        response.setOfferExpiresAt(ride.getRequestedAt() == null
                ? null
                : ride.getRequestedAt().plus(offerLifetimeMinutes, ChronoUnit.MINUTES));
        response.setRiderTrips(completedTrips(ride.getRiderId()));
        Rider rider = rider(ride.getRiderId());
        if (rider != null) {
            response.setRiderName(rider.name());
            response.setRiderRating(rider.rating());
        }
        return response;
    }

    private long completedTrips(UUID riderId) {
        try {
            return rideRepository.countByRiderIdAndStatus(riderId, RideStatus.COMPLETED);
        } catch (RuntimeException e) {
            log.warn("Could not count completed trips for rider {}: {}", riderId, e.getMessage());
            return 0L;
        }
    }

    private Rider rider(UUID riderId) {
        if (internalToken == null || internalToken.isBlank()) {
            log.debug("Internal token not configured; rider details omitted for {}", riderId);
            return null;
        }
        try {
            UserApiResponse<InternalUserDto> response = authServiceClient.getUser(internalToken, riderId);
            InternalUserDto user = response == null ? null : response.getData();
            return user == null ? null : new Rider(user.getName(), user.getRating());
        } catch (RuntimeException e) {
            log.warn("Could not read rider {} from auth-service: {}", riderId, e.getMessage());
            return null;
        }
    }

    private record Rider(String name, Double rating) {
    }
}
