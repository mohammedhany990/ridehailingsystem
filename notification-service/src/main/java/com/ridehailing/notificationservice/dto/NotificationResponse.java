package com.ridehailing.notificationservice.dto;

import com.ridehailing.notificationservice.entity.Notification;
import com.ridehailing.notificationservice.service.NotificationParameters;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

public record NotificationResponse(
        UUID id,
        String type,
        String audience,
        Map<String, String> params,
        UUID rideId,
        boolean read,
        Instant createdAt
) {
    public static NotificationResponse from(Notification n) {
        return new NotificationResponse(
                n.getId(),
                n.getType().name(),
                n.getAudience(),
                NotificationParameters.read(n.getParams()),
                n.getRideId(),
                n.isRead(),
                n.getCreatedAt()
        );
    }
}
