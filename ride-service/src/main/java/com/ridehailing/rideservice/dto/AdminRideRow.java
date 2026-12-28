package com.ridehailing.rideservice.dto;

import com.ridehailing.rideservice.entity.RideStatus;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

public record AdminRideRow(
        UUID id,
        RideStatus status,
        String vehicleType,
        UUID riderId,
        UUID driverId,
        Double pickupLat,
        Double pickupLng,
        Double dropoffLat,
        Double dropoffLng,
        Instant requestedAt,
        Instant acceptedAt,
        Instant startedAt,
        Instant completedAt,
        Double distanceKm,
        BigDecimal estimatedFare,
        BigDecimal fareTotal,
        String currency,
        String cancellationReason,
        String cancelledBy,
        BigDecimal cancellationFee
) {
}
