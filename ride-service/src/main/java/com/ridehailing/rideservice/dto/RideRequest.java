package com.ridehailing.rideservice.dto;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import lombok.*;



@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class RideRequest {
    @NotNull(message = "Pickup latitude is required")
    @DecimalMin(value = "-90.0",  message = "Invalid pickup latitude")
    @DecimalMax(value = "90.0",   message = "Invalid pickup latitude")
    private Double pickupLat;

    @NotNull(message = "Pickup longitude is required")
    @DecimalMin(value = "-180.0", message = "Invalid pickup longitude")
    @DecimalMax(value = "180.0",  message = "Invalid pickup longitude")
    private Double pickupLng;

    @NotNull(message = "Dropoff latitude is required")
    @DecimalMin(value = "-90.0",  message = "Invalid dropoff latitude")
    @DecimalMax(value = "90.0",   message = "Invalid dropoff latitude")
    private Double dropoffLat;

    @NotNull(message = "Dropoff longitude is required")
    @DecimalMin(value = "-180.0", message = "Invalid dropoff longitude")
    @DecimalMax(value = "180.0",  message = "Invalid dropoff longitude")
    private Double dropoffLng;

    @jakarta.validation.constraints.Size(max = 255, message = "Pickup address is too long")
    private String pickupAddress;

    @jakarta.validation.constraints.Size(max = 255, message = "Dropoff address is too long")
    private String dropoffAddress;

    @jakarta.validation.constraints.Pattern(regexp = "(?i)en|ar", message = "Address language must be en or ar")
    private String pickupAddressLanguage;

    @jakarta.validation.constraints.Pattern(regexp = "(?i)en|ar", message = "Address language must be en or ar")
    private String dropoffAddressLanguage;

    @jakarta.validation.constraints.Min(value = 1, message = "Invalid trip duration")
    @jakarta.validation.constraints.Max(value = 1440, message = "Invalid trip duration")
    private Integer tripDurationMinutes;

    @jakarta.validation.constraints.Pattern(
            regexp = "(?i)MOTO|STANDARD|COMFORT|XL|PREMIUM",
            message = "Vehicle type must be MOTO, STANDARD, COMFORT, XL or PREMIUM")
    @Builder.Default
    private String vehicleType = "STANDARD";

    @Positive(message = "Proposed fare must be positive")
    private java.math.BigDecimal proposedFare;

    @jakarta.validation.constraints.Min(value = 0, message = "Invalid route choice")
    @jakarta.validation.constraints.Max(value = 2, message = "Invalid route choice")
    private Integer routeIndex;

    @Positive(message = "Estimated fare must be positive")
    private java.math.BigDecimal estimatedFare;

    @Positive(message = "Distance must be positive")
    private Double distanceKm;

    @jakarta.validation.constraints.Size(max = 64, message = "Promo code is too long")
    private String promoCode;

    @Positive(message = "Search radius must be positive")
    @DecimalMax(value = "50.0",   message = "Search radius cannot exceed 50 km")
    @Builder.Default
    private Double searchRadiusKm = 5.0;
}
