package com.ridehailing.rideservice.dto;

import java.time.Instant;
import java.util.UUID;

public record ComplaintRow(
        UUID id,
        UUID rideId,
        UUID riderId,
        UUID driverId,
        String category,
        String body,
        String status,
        String resolution,
        String resolvedByEmail,
        Instant resolvedAt,
        String createdByEmail,
        Instant createdAt
) {
}
