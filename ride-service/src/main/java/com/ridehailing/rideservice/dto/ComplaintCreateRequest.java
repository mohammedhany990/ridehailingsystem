package com.ridehailing.rideservice.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.UUID;

public record ComplaintCreateRequest(
        @NotNull(message = "A ride is required")
        UUID rideId,
        @NotBlank(message = "A category is required")
        @Size(max = 64, message = "Keep the category under 64 characters")
        String category,
        @NotBlank(message = "The complaint needs what the rider or driver said")
        @Size(max = 1000, message = "Keep the complaint under 1000 characters")
        String body,
        @Size(max = 500, message = "Keep the reason under 500 characters")
        String reason
) {
}
