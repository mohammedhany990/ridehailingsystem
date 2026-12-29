package com.ridehailing.rideservice.dto;

import com.ridehailing.rideservice.entity.RideStatus;
import lombok.*;

import java.time.Instant;
import java.util.UUID;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class RideResponse {
    private UUID                 id;
    private UUID                 riderId;
    private UUID                 driverId;
    private RideStatus           status;
    private String vehicleType;
    private Integer routeIndex;
    private java.math.BigDecimal estimatedFare;
    private Double distanceKm;

    private java.math.BigDecimal proposedFare;

    private java.math.BigDecimal negotiatedAmount;
    private Double               pickupLat;
    private Double               pickupLng;
    private Double               dropoffLat;
    private Double               dropoffLng;
    private String               pickupAddress;
    private String               dropoffAddress;
    private Integer              tripDurationMinutes;
    private String               pickupAddressLanguage;
    private String               dropoffAddressLanguage;

    private Instant offerExpiresAt;
    private String  riderName;
    private Double  riderRating;
    private Long    riderTrips;
    private Instant        requestedAt;
    private Instant        acceptedAt;
    private Instant        startedAt;
    private Instant        completedAt;
    private boolean        endedEarly;
    private String         endReason;
    private FareResponse         fare;
    private CancellationResponse cancellation;
}
