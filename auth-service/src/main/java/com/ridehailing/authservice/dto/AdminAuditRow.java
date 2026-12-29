package com.ridehailing.authservice.dto;

import java.time.Instant;
import java.util.UUID;

public record AdminAuditRow(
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
