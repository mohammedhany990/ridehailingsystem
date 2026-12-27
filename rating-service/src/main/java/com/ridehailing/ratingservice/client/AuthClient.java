package com.ridehailing.ratingservice.client;

import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;

import java.util.UUID;

@FeignClient(name = "auth-service", url = "${feign.client.config.auth-service.url:http://localhost:8081}")
public interface AuthClient {

    @PutMapping("/api/internal/users/{userId}/rating")
    void updateRating(@PathVariable("userId") UUID userId,
                      @RequestBody RatingUpdateRequest request,
                      @RequestHeader("X-Internal-Token") String internalToken);
}
