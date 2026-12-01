package com.ridehailing.paymentservice.event;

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
        java.math.BigDecimal fareAmount,
        String currency
) {
    public RideEvent(String eventType, UUID rideId, UUID riderId, UUID driverId, String reason, Instant occurredAt) {
        this(eventType, rideId, riderId, driverId, reason, occurredAt, null, null);
    }
}
