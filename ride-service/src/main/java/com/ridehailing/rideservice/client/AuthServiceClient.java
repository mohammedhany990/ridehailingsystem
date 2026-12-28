package com.ridehailing.rideservice.client;

import com.ridehailing.contract.ApiResponse;
import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;

import java.util.List;
import java.util.UUID;

@FeignClient(name = "auth-service", url = "${feign.client.config.auth-service.url:http://localhost:8081}")
public interface AuthServiceClient {

    @PostMapping("/api/internal/users/suspended")
    ApiResponse<List<UUID>> suspendedAccounts(@RequestHeader("X-Internal-Token") String internalToken,
                                              @RequestBody List<UUID> ids);
}
