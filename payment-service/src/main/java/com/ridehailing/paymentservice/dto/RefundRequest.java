package com.ridehailing.paymentservice.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record RefundRequest(
        @NotBlank(message = "A reason is required")
        @Size(max = 500, message = "Keep the reason under 500 characters")
        String reason
) {
}
