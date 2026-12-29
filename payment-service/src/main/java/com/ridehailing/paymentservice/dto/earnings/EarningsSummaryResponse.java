package com.ridehailing.paymentservice.dto.earnings;

import java.util.List;

/**
 * Driver earnings for one period: the period totals, then the same figures broken down
 * month by month and day by day. nextPayoutAt is the next scheduled payout run.
 *
 * <p>timeZone is the zone every day and month in this response was bucketed in, and asOf is
 * today's date in that zone. A client that needs to know which day it is - to default to the
 * current month, or to highlight today - reads asOf instead of the clock on the device, which
 * can sit in another zone and quietly ask for the wrong day.</p>
 */
public record EarningsSummaryResponse(
        EarningsPeriod period,
        String currency,
        EarningsTotals totals,
        List<EarningsMonth> months,
        String nextPayoutAt,
        String timeZone,
        String asOf
) {
}
