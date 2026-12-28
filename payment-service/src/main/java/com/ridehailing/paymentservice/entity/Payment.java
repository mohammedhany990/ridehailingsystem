package com.ridehailing.paymentservice.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "payments")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class Payment {

    @Id
    private UUID id;

    @Column(nullable = false, unique = true)
    private UUID rideId;

    @Column(nullable = false)
    private UUID riderId;

    private UUID driverId;

    @Column(nullable = false, precision = 10, scale = 2)
    private BigDecimal amount;

    @Column(nullable = false, length = 3)
    private String currency;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private PaymentStatus status;

    private String stripePaymentIntentId;

    private String failureReason;

    /** How the rider paid: CARD through the gateway, or CASH handed to the driver. */
    @Column(length = 16)
    private String paymentMethod;

    /** Tip the rider added on top of the fare. Null on rows written before tips were tracked. */
    @Column(precision = 10, scale = 2)
    private BigDecimal tipAmount;

    /** The platform's commission on this trip, taken out of the driver's earnings. */
    @Column(precision = 10, scale = 2)
    private BigDecimal serviceFeeAmount;

    @Column(nullable = false)
    private Instant createdAt;

    private Instant updatedAt;
}
