package com.ridehailing.rideservice.dto;

import java.util.UUID;

public record AdminActionOutcome(
        AdminRideRow ride,
        AdminAuditRow audit,
        UUID openRideId
) {
}
