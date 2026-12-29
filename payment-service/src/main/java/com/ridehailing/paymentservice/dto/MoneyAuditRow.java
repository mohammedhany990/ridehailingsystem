package com.ridehailing.paymentservice.dto;

import java.time.Instant;
import java.util.UUID;

public record MoneyAuditRow(
        UUID id,
        UUID actorId,
        String actorEmail,
        String actorRole,
        String action,
        String targetType,
        String targetId,
        String reason,
        String details,
        Instant createdAt
) {
}
