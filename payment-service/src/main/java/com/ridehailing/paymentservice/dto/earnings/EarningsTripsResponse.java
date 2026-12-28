package com.ridehailing.paymentservice.dto.earnings;

import java.util.List;

/** One page of the driver's trips for a period, newest first. page is zero-based. */
public record EarningsTripsResponse(
        List<EarningsTripRow> items,
        int page,
        int size,
        long total,
        String currency
) {
}
