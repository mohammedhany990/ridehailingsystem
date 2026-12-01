package com.ridehailing.rideservice.event;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

public record RideEvent(
        String eventType,
        UUID rideId,
        UUID riderId,
        UUID driverId,
        String reason,
        Instant occurredAt,
        BigDecimal fareAmount,
        String currency
) {
    public static RideEvent of(String eventType, UUID rideId, UUID riderId, UUID driverId, String reason) {
        return new RideEvent(eventType, rideId, riderId, driverId, reason, Instant.now(), null, null);
    }

    public static RideEvent completed(UUID rideId, UUID riderId, UUID driverId, BigDecimal fareAmount, String currency) {
        return new RideEvent("RIDE_COMPLETED", rideId, riderId, driverId, null, Instant.now(), fareAmount, currency);
    }
}
