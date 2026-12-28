package com.ridehailing.paymentservice.dto.earnings;

import java.math.BigDecimal;
import java.util.List;

/** One calendar month of the requested period, with its own totals and its days. */
public record EarningsMonth(
        String key,
        String label,
        long trips,
        BigDecimal grossEarnings,
        BigDecimal netEarnings,
        List<EarningsDay> days
) {
}
