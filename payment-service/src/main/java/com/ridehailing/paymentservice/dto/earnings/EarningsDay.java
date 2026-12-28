package com.ridehailing.paymentservice.dto.earnings;

import java.math.BigDecimal;

/**
 * One calendar day of the requested period.
 * key is an ISO date (2026-12-28). label carries the same value and is deliberately not
 * localised, so the client formats it in whichever language it is showing.
 */
public record EarningsDay(
        String key,
        String label,
        long trips,
        BigDecimal grossEarnings,
        BigDecimal netEarnings
) {
}
