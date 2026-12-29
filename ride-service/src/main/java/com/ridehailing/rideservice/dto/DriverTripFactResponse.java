package com.ridehailing.rideservice.dto;

import java.time.Instant;
import java.util.UUID;

/**
 * One trip of a driver as earnings needs it: what it was, when it ran, how far it went and,
 * for a cancellation, who cancelled it.
 */
public record DriverTripFactResponse(
        UUID rideId,
        String status,
        Instant requestedAt,
        Instant startedAt,
        Instant completedAt,
        Double distanceKm,
        String cancelledBy,
        Double pickupLat,
        Double pickupLng,
        Double dropoffLat,
        Double dropoffLng,
        String pickupAddress,
        String dropoffAddress
) {
}
