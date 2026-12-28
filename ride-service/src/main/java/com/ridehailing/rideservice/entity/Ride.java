package com.ridehailing.rideservice.entity;

import com.ridehailing.rideservice.exception.InvalidRideStateException;
import com.ridehailing.rideservice.exception.RideCancellationNotAllowedException;
import jakarta.persistence.*;
import lombok.*;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(
        name = "rides",
        indexes = {
                @Index(name = "idx_ride_rider_id", columnList = "riderId"),
                @Index(name = "idx_ride_driver_id", columnList = "driverId"),
                @Index(name = "idx_ride_status", columnList = "status"),
                @Index(name = "idx_ride_rider_requested", columnList = "riderId, requestedAt"),
                @Index(name = "idx_ride_driver_requested", columnList = "driverId, requestedAt")
        }
)
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class Ride {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(nullable = false)
    private UUID riderId;

    private UUID driverId;

    @Column(unique = true)
    private UUID activeRiderKey;

    @Column(unique = true)
    private UUID activeDriverKey;

    @Version
    @Column(nullable = false, columnDefinition = "bigint default 0")
    @Builder.Default
    private long version = 0L;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    @Builder.Default
    private RideStatus status = RideStatus.REQUESTED;

    @Column(nullable = false)
    private String vehicleType = "STANDARD";

    @Column(nullable = false)
    private Double pickupLat;

    @Column(nullable = false)
    private Double pickupLng;

    @Column(nullable = false)
    private Double dropoffLat;

    @Column(nullable = false)
    private Double dropoffLng;

    @Column(length = 255)
    private String pickupAddress;

    @Column(length = 255)
    private String dropoffAddress;

    private Integer tripDurationMinutes;

    @Column(length = 8)
    private String pickupAddressLanguage;

    @Column(length = 8)
    private String dropoffAddressLanguage;

    @Column(nullable = false)
    @Builder.Default
    private Instant requestedAt = Instant.now();

    @Column(precision = 10, scale = 2)
    private java.math.BigDecimal proposedFare;

    private Integer routeIndex;

    private java.math.BigDecimal estimatedFare;

    @Column(length = 64)
    private String promoCode;

    private Double distanceKm;

    @Column(precision = 10, scale = 2)
    private java.math.BigDecimal negotiatedAmount;

    private Instant acceptedAt;
    private Instant startedAt;
    private Instant completedAt;

    @Column(nullable = false, columnDefinition = "boolean default false")
    @Builder.Default
    private boolean endedEarly = false;

    @Column(length = 64)
    private String endReason;

    @OneToOne(mappedBy = "ride", cascade = CascadeType.ALL, orphanRemoval = true)
    private Fare fare;

    @OneToOne(mappedBy = "ride", cascade = CascadeType.ALL, orphanRemoval = true)
    private RideCancellation cancellation;

    public void accept(UUID driverId) {
        assertStatus(RideStatus.REQUESTED);
        this.driverId = driverId;
        this.activeDriverKey = driverId;
        this.status = RideStatus.ACCEPTED;
        this.acceptedAt = Instant.now();
    }

    public void start() {
        assertStatus(RideStatus.ACCEPTED);
        this.status = RideStatus.IN_PROGRESS;
        this.startedAt = Instant.now();
    }

    public void complete() {
        assertStatus(RideStatus.IN_PROGRESS);
        this.status = RideStatus.COMPLETED;
        this.activeRiderKey = null;
        this.activeDriverKey = null;
        this.completedAt = Instant.now();
    }

    public void endEarly(String reason) {
        assertStatus(RideStatus.IN_PROGRESS);
        this.status = RideStatus.COMPLETED;
        this.endedEarly = true;
        this.endReason = reason;
        this.activeRiderKey = null;
        this.activeDriverKey = null;
        this.completedAt = Instant.now();
    }

    public void cancel(String cancelledBy, String reason) {
        if (status == RideStatus.IN_PROGRESS) {
            throw new RideCancellationNotAllowedException(
                    "This trip has already started and can no longer be cancelled");
        }
        if (status == RideStatus.COMPLETED || status == RideStatus.CANCELLED) {
            throw new InvalidRideStateException("Cannot cancel a " + status + " ride");
        }
        this.status = RideStatus.CANCELLED;
        this.activeRiderKey = null;
        this.activeDriverKey = null;
        this.cancellation = RideCancellation.builder()
                .ride(this)
                .cancelledBy(cancelledBy)
                .reason(reason)
                .cancelledAt(Instant.now())
                .build();
    }

    private void assertStatus(RideStatus expected) {
        if (this.status != expected) {
            throw new InvalidRideStateException(
                    "Expected " + expected + " but was " + this.status
            );
        }
    }
}