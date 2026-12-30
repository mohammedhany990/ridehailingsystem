package com.ridehailing.locationservice.scheduler;

import com.ridehailing.locationservice.client.UserServiceClient;
import com.ridehailing.locationservice.entity.DriverLocation;
import com.ridehailing.locationservice.repository.DriverLocationRepository;
import io.github.resilience4j.circuitbreaker.annotation.CircuitBreaker;
import lombok.RequiredArgsConstructor;
import net.javacrumbs.shedlock.spring.annotation.SchedulerLock;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Slf4j
@Component
@RequiredArgsConstructor
public class StaleDriverScheduler {

    private final DriverLocationRepository locationRepository;
    private final UserServiceClient userServiceClient;
    private final com.ridehailing.locationservice.service.RedisLocationService redisLocationService;

    @org.springframework.beans.factory.annotation.Value("${app.internal-token:}")
    private String internalToken;

    @Scheduled(fixedDelay = 60_000)
    @SchedulerLock(name = "staleDriverOffline", lockAtLeastFor = "PT10S", lockAtMostFor = "PT3M")
    @CircuitBreaker(name = "user", fallbackMethod = "fallback")
    public void markStaleDriversOffline() {

        Instant cutoff = Instant.now().minusSeconds(120);

        List<DriverLocation> staleDrivers =
                locationRepository.findByLastHeartbeatBefore(cutoff);

        if (staleDrivers.isEmpty()) {
            return;
        }

        List<UUID> driverIds = staleDrivers.stream()
                .map(location -> UUID.fromString(location.getDriverId()))
                .toList();

        // Taking a silent driver out of the dispatch index is enough to stop offers reaching them,
        // and it is what the next ping undoes. Writing them offline would flip the driver's own
        // switch while their phone is merely in a pocket, which is the opposite of what they chose.
        driverIds.forEach(id -> redisLocationService.delete(id.toString()));

        // The one status this sweep still settles is a ride nobody is driving any more: an abandoned
        // trip must not hold the driver out of service for good.
        userServiceClient.releaseStaleRides(internalToken, driverIds);

        log.info("Dropped {} stale drivers from dispatch.", driverIds.size());
    }

    public void fallback(Throwable t) {
        log.error("Failed to mark stale drivers offline: {}", t.getMessage(), t);
    }
}