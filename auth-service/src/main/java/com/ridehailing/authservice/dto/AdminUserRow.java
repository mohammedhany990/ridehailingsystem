package com.ridehailing.authservice.dto;

import com.ridehailing.authservice.entity.Role;

import java.time.LocalDateTime;
import java.util.UUID;

public record AdminUserRow(
        UUID id,
        String name,
        String email,
        String phone,
        Role role,
        boolean enabled,
        Double rating,
        boolean suspended,
        String suspensionReason,
        LocalDateTime createdAt
) {
}
