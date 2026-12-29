package com.ridehailing.locationservice.client;


import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;

import java.util.List;
import java.util.UUID;

@FeignClient(name = "user-service", url = "${feign.client.config.user-service.url}")
public interface UserServiceClient {

    @PostMapping("/api/internal/drivers/release-stale")
    void releaseStaleRides(
            @RequestHeader("X-Internal-Token") String internalToken,
            @RequestBody List<UUID> driverIds
    );

    @PostMapping("/api/internal/drivers/mark-offline")
    void markDriversOffline(
            @RequestHeader("X-Internal-Token") String internalToken,
            @RequestBody List<UUID> driverIds
    );
}