package com.ridehailing.rideservice.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record OutboxStatusResponse(
        long pending,
        long dead,
        List<DeadEvent> deadEvents
) {
    public record DeadEvent(
            UUID id,
            String eventType,
            UUID rideId,
            BigDecimal fareAmount,
            String currency,
            int attempts,
            String lastError,
            Instant createdAt
    ) {
    }
}
