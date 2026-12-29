package com.ridehailing.rideservice.dto;

import lombok.*;

import java.util.UUID;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class RideDriverCardResponse {
    private UUID driverId;
    private String name;
    private String phone;
    private boolean hasAvatar;
    private Double rating;
    private Integer totalRatings;
    private Integer totalRides;
    private String vehicleType;
    private String plateNumber;
    private String make;
    private String model;
    private String color;
    private Integer year;
}
