package com.ridehailing.authservice.dto;

import java.util.List;

public record AdminAuditPage(
        List<AdminAuditRow> items,
        long total,
        int page,
        int size
) {
}
