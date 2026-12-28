package com.ridehailing.paymentservice.dto.earnings;

import java.math.BigDecimal;
import java.util.UUID;

/**
 * One completed, paid trip as the driver sees it in the earnings list.
 *
 * <p>fromLabel and toLabel are finished place names for display. The coordinates behind them
 * travel too, so the client can draw or re-label the route in whichever language it is showing
 * instead of being stuck with the string the server happened to geocode. Both are null on a
 * trip whose ride row has no coordinates.</p>
 */
public record EarningsTripRow(
        UUID id,
        String startedAt,
        String fromLabel,
        String toLabel,
        Double pickupLat,
        Double pickupLng,
        Double dropoffLat,
        Double dropoffLng,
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
