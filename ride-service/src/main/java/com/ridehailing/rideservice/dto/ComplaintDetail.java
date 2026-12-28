package com.ridehailing.rideservice.dto;

import java.util.List;

public record ComplaintDetail(
        ComplaintRow complaint,
        List<AdminAuditRow> adminActions
) {
}
