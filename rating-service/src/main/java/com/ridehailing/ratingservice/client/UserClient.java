package com.ridehailing.ratingservice.client;

import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;

import java.util.UUID;

@FeignClient(name = "user-service", url = "${feign.client.config.user-service.url:http://localhost:8082}")
public interface UserClient {

    @PutMapping("/api/internal/drivers/{userId}/rating")
    void updateRating(@PathVariable("userId") UUID userId,
                      @RequestBody RatingUpdateRequest request,
                      @RequestHeader("X-Internal-Token") String internalToken);
}
