package com.ridehailing.rideservice.dto;

import java.math.BigDecimal;
import java.util.List;

public record AdminRideDetail(
        AdminRideRow ride,
        BigDecimal proposedFare,
        BigDecimal negotiatedAmount,
        Integer routeIndex,
        String promoCode,
        List<AdminTimelineStep> timeline,
        List<AdminAuditRow> adminActions
) {
}
