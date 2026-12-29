package com.ridehailing.rideservice.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record ComplaintUpdateRequest(
        @NotBlank(message = "A status is required")
        String status,
        @Size(max = 1000, message = "Keep the resolution under 1000 characters")
        String resolution
) {
}
