package com.ridehailing.paymentservice.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

public record PayoutRow(
        UUID driverId,
        long rideCount,
        BigDecimal grossAmount,
        BigDecimal commissionAmount,
        BigDecimal netAmount,
        String currency,
        boolean paid,
        UUID payoutId,
        String markedByEmail,
        Instant markedAt
) {
}
