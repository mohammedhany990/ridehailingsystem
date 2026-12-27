package com.ridehailing.authservice.dto;

import jakarta.validation.constraints.Pattern;
import lombok.Data;

@Data
public class LanguageRequest {

    @Pattern(regexp = "en|ar", message = "language must be en or ar")
    private String language;
}
