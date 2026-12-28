package com.ridehailing.rideservice.dto;

import java.time.Instant;

public record AdminTimelineStep(
        String status,
        Instant at,
        String actor,
        String note
) {
}
