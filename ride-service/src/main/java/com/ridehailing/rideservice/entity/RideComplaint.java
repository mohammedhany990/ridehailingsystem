package com.ridehailing.rideservice.entity;

import jakarta.persistence.*;
import lombok.*;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(
        name = "ride_complaints",
        indexes = {
                @Index(name = "idx_complaints_ride", columnList = "rideId"),
                @Index(name = "idx_complaints_status_created", columnList = "status,createdAt")
        }
)
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class RideComplaint {

    @Id
    private UUID id;

    @Column(nullable = false, updatable = false)
    private UUID rideId;

    @Column(nullable = false, updatable = false)
    private UUID riderId;

    @Column(updatable = false)
    private UUID driverId;

    @Column(nullable = false, updatable = false, length = 64)
    private String category;

    @Column(nullable = false, updatable = false, length = 1000)
    private String body;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 32)
    private ComplaintStatus status;

    @Column(length = 1000)
    private String resolution;

    private UUID resolvedBy;

    @Column(length = 255)
    private String resolvedByEmail;

    private Instant resolvedAt;

    @Column(nullable = false, updatable = false)
    private UUID createdBy;

    @Column(nullable = false, updatable = false, length = 255)
    private String createdByEmail;

    @Column(nullable = false, updatable = false)
    private Instant createdAt;
}
