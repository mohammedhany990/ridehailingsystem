package com.ridehailing.rideservice.service;

import com.ridehailing.rideservice.dto.DriverTripFactResponse;
import com.ridehailing.rideservice.entity.Ride;
import com.ridehailing.rideservice.repository.RideRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * Reads the trips behind a driver's earnings page.
 *
 * <p>The window is widened by a day on each side because the caller attributes a trip by the
 * instant it was completed in its own time zone; the caller does the exact filtering. This
 * endpoint exists only so the money side never has to guess at trip facts.</p>
 */
@Service
@RequiredArgsConstructor
public class EarningsTripService {

    private final RideRepository rideRepository;

    @Transactional(readOnly = true)
    public List<DriverTripFactResponse> tripsForDriver(UUID driverId, LocalDate from, LocalDate to) {
        Instant windowFrom = from.minusDays(1).atStartOfDay(ZoneOffset.UTC).toInstant();
        Instant windowTo = to.plusDays(2).atStartOfDay(ZoneOffset.UTC).toInstant();

        List<Ride> rides = rideRepository.findDriverTripsForEarnings(driverId, windowFrom, windowTo);
        List<DriverTripFactResponse> facts = new ArrayList<>(rides.size());
        for (Ride ride : rides) {
            facts.add(new DriverTripFactResponse(
                    ride.getId(),
                    ride.getStatus() != null ? ride.getStatus().name() : null,
                    ride.getRequestedAt(),
                    ride.getStartedAt(),
                    ride.getCompletedAt(),
                    ride.getDistanceKm(),
                    ride.getCancellation() != null ? ride.getCancellation().getCancelledBy() : null,
                    ride.getPickupLat(),
                    ride.getPickupLng(),
                    ride.getDropoffLat(),
                    ride.getDropoffLng(),
                    ride.getPickupAddress(),
                    ride.getDropoffAddress()));
        }
        return facts;
    }
}
