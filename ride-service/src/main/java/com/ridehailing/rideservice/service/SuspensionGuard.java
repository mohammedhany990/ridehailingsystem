package com.ridehailing.rideservice.service;

import com.ridehailing.rideservice.client.AuthServiceClient;
import com.ridehailing.rideservice.exception.ForbiddenRideAccessException;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Set;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class SuspensionGuard {

    private final AuthServiceClient authServiceClient;

    @Value("${app.internal-token:}")
    private String internalToken;

    public void requireActive(String role, UUID userId) {
        if (suspendedAmong(List.of(userId)).contains(userId)) {
            throw new ForbiddenRideAccessException(
                    "This " + role + " account is suspended. Contact support.");
        }
    }

    public Set<UUID> suspendedAmong(List<UUID> driverIds) {
        if (driverIds == null || driverIds.isEmpty()) {
            return Set.of();
        }
        try {
            var response = authServiceClient.suspendedAccounts(internalToken, driverIds);
            if (response == null || !response.isSuccess() || response.getData() == null) {
                return Set.of();
            }
            return Set.copyOf(response.getData());
        } catch (RuntimeException e) {
            log.warn("Could not check suspensions for {} drivers: {}", driverIds.size(), e.toString());
            return Set.of();
        }
    }
}
