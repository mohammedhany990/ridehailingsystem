package com.ridehailing.rideservice.client.dto;

import lombok.*;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
public class VehicleCardDto {
    private String vehicleType;
    private String plateNumber;
    private String make;
    private String model;
    private String color;
    private Integer year;
}
