package com.ridehailing.rideservice.client;

import com.ridehailing.rideservice.client.dto.InternalUserDto;
import com.ridehailing.rideservice.client.dto.UserApiResponse;
import com.ridehailing.rideservice.client.dto.UserCardDto;
import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestHeader;

import java.util.UUID;

@FeignClient(name = "auth-service", url = "${feign.client.config.auth-service.url:http://localhost:8081}")
public interface AuthServiceClient {

    @GetMapping("/api/internal/users/{id}")
    UserApiResponse<InternalUserDto> getUser(
            @RequestHeader("X-Internal-Token") String internalToken,
            @PathVariable("id") UUID id
    );

    @GetMapping("/api/internal/users/{userId}/card")
    UserApiResponse<UserCardDto> userCard(
            @RequestHeader("X-Internal-Token") String internalToken,
            @PathVariable("userId") UUID userId
    );
}
