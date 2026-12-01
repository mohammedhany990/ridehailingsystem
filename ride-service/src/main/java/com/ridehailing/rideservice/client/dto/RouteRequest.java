package com.ridehailing.rideservice.client.dto;


import lombok.*;

@Setter
@Getter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class RouteRequest {

    private double pickupLat;
    private double pickupLng;

    private double dropoffLat;
    private double dropoffLng;

    private Integer routeIndex;

    public RouteRequest(double pickupLat, double pickupLng, double dropoffLat, double dropoffLng) {
        this(pickupLat, pickupLng, dropoffLat, dropoffLng, null);
    }
}
