package com.ridehailing.paymentservice.dto.earnings;

import java.math.BigDecimal;
import java.util.UUID;

/** One completed, paid trip as the driver sees it in the earnings list. */
public record EarningsTripRow(
        UUID id,
        String startedAt,
        String fromLabel,
        String toLabel,
        Double distanceKm,
        Long durationMin,
        BigDecimal fare,
        BigDecimal tip,
        BigDecimal serviceFee,
        BigDecimal net,
        String paymentMethod,
        String currency
) {
}
