package com.ridehailing.rideservice.entity;

import jakarta.persistence.*;
import lombok.*;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(
        name = "ride_dispatch_offers",
        uniqueConstraints = @UniqueConstraint(name = "uq_dispatch_ride_driver", columnNames = {"ride_id", "driverId"}),
        indexes = {
                @Index(name = "idx_dispatch_driver_status", columnList = "driverId, status"),
                @Index(name = "idx_dispatch_ride", columnList = "ride_id")
        }
)
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class DispatchOffer {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "ride_id", nullable = false)
    private Ride ride;

    @Column(nullable = false)
    private UUID driverId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    @Builder.Default
    private DispatchOfferStatus status = DispatchOfferStatus.PENDING;

    @Column(nullable = false)
    @Builder.Default
    private Instant offeredAt = Instant.now();

    private Instant resolvedAt;

    public void resolve(DispatchOfferStatus outcome) {
        this.status = outcome;
        this.resolvedAt = Instant.now();
    }
}
