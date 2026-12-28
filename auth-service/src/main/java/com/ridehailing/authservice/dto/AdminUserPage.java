package com.ridehailing.authservice.dto;

import java.util.List;

public record AdminUserPage(
        List<AdminUserRow> items,
        long total,
        int page,
        int size
) {
}
