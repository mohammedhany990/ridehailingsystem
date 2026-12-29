package com.ridehailing.authservice.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record ChangePasswordRequest(
        @NotBlank(message = "Your current password is required")
        String currentPassword,
        @NotBlank(message = "A new password is required")
        @Size(min = 8, max = 72, message = "Use at least 8 characters")
        String newPassword
) {
}
