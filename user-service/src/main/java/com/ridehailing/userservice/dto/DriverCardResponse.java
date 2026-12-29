package com.ridehailing.userservice.dto;

import lombok.Builder;
import lombok.Data;

import java.util.UUID;

@Data
@Builder
public class DriverCardResponse {
    private UUID userId;
    private Double rating;
    private Integer totalRatings;
    private Integer totalRides;
    private VehicleResponse vehicle;
}
