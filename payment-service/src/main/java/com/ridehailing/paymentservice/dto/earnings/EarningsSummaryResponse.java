package com.ridehailing.paymentservice.dto.earnings;

import java.util.List;

/**
 * Driver earnings for one period: the period totals, then the same figures broken down
 * month by month and day by day. nextPayoutAt is the next scheduled payout run.
 */
public record EarningsSummaryResponse(
        EarningsPeriod period,
        String currency,
        EarningsTotals totals,
        List<EarningsMonth> months,
        String nextPayoutAt
) {
}
