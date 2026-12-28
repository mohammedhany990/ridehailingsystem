package com.ridehailing.paymentservice.dto.earnings;

import java.math.BigDecimal;

/**
 * Period totals. Every money figure is in {@code currency}.
 *
 * <ul>
 *   <li>grossEarnings: trip fares paid by riders in the period.</li>
 *   <li>tips, bonuses: paid on top of the fares.</li>
 *   <li>serviceFee: the platform's commission, deducted from the driver.</li>
 *   <li>netEarnings = grossEarnings + tips + bonuses - serviceFee.</li>
 *   <li>cashCollected: money the driver physically took from riders.</li>
 *   <li>cardCollected: money the platform took on the driver's behalf.</li>
 *   <li>owedToDriver = netEarnings - cashCollected, the balance still to be paid out.</li>
 *   <li>averagePerTrip = grossEarnings / trips; averagePerHour = netEarnings / hours online.
 *       Both are null when there is nothing to divide by.</li>
 * </ul>
 */
public record EarningsTotals(
        long trips,
        BigDecimal grossEarnings,
        BigDecimal serviceFee,
        BigDecimal netEarnings,
        BigDecimal tips,
        BigDecimal bonuses,
        BigDecimal cashCollected,
        BigDecimal cardCollected,
        BigDecimal owedToDriver,
        long onlineMinutes,
        long cancelledTrips,
        BigDecimal averagePerTrip,
        BigDecimal averagePerHour,
        String currency
) {
}
