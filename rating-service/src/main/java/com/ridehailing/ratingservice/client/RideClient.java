package com.ridehailing.ratingservice.client;

import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestHeader;

import java.util.UUID;

@FeignClient(name = "ride-service", url = "${feign.client.config.ride-service.url:http://localhost:8083}")
public interface RideClient {

    @GetMapping("/api/rides/{rideId}")
    RideEnvelope getRide(@PathVariable("rideId") UUID rideId,
                         @RequestHeader("Authorization") String authorization);
}
