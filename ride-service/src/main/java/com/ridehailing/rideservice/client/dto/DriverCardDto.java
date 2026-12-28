package com.ridehailing.rideservice.client.dto;

import lombok.*;

import java.util.UUID;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
public class DriverCardDto {
    private UUID userId;
    private Double rating;
    private Integer totalRatings;
    private Integer totalRides;
    private VehicleCardDto vehicle;
}
