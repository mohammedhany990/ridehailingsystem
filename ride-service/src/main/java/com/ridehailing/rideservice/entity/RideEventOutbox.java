package com.ridehailing.rideservice.entity;

import com.ridehailing.rideservice.event.RideEvent;
import jakarta.persistence.*;
import lombok.*;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(
        name = "ride_event_outbox",
        indexes = {
                @Index(name = "idx_ride_event_outbox_status", columnList = "status, createdAt"),
                @Index(name = "idx_ride_event_outbox_ride", columnList = "rideId")
        }
)
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class RideEventOutbox {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(nullable = false, length = 64)
    private String eventType;

    @Column(nullable = false)
    private UUID rideId;

    private UUID riderId;

    private UUID driverId;

    @Column(length = 255)
    private String reason;

    @Column(precision = 10, scale = 2)
    private BigDecimal fareAmount;

    @Column(length = 3)
    private String currency;

    @Column(nullable = false)
    private Instant occurredAt;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    @Builder.Default
    private OutboxStatus status = OutboxStatus.PENDING;

    @Column(nullable = false)
    @Builder.Default
    private int attempts = 0;

    @Column(length = 500)
    private String lastError;

    @Column(nullable = false)
    @Builder.Default
    private Instant createdAt = Instant.now();

    private Instant sentAt;

    public static RideEventOutbox pending(RideEvent event) {
        return RideEventOutbox.builder()
                .eventType(event.eventType())
                .rideId(event.rideId())
                .riderId(event.riderId())
                .driverId(event.driverId())
                .reason(event.reason())
                .fareAmount(event.fareAmount())
                .currency(event.currency())
                .occurredAt(event.occurredAt())
                .status(OutboxStatus.PENDING)
                .attempts(0)
                .createdAt(Instant.now())
                .build();
    }

    public RideEvent toEvent() {
        return new RideEvent(eventType, rideId, riderId, driverId, reason, occurredAt, fareAmount, currency);
    }

    public void markSent(Instant when) {
        this.status = OutboxStatus.SENT;
        this.sentAt = when;
        this.lastError = null;
    }

    public void markDead(String error) {
        this.status = OutboxStatus.DEAD;
        this.lastError = error == null || error.length() <= 500 ? error : error.substring(0, 500);
    }

    public void markAttemptFailed(String error) {
        this.attempts = this.attempts + 1;
        this.lastError = error == null || error.length() <= 500 ? error : error.substring(0, 500);
    }
}
