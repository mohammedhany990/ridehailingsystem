package com.ridehailing.userservice.service;

import com.ridehailing.userservice.entity.DriverOnlineSession;
import com.ridehailing.userservice.repository.DriverOnlineSessionRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.UUID;

/**
 * Records when a driver was online, so their earnings can show real online time.
 *
 * <p>Every write runs in its own transaction and swallows its own failure: a problem in this
 * ledger must never stop a driver from going online or offline. Reading is exact: a session is
 * clipped to the requested window before the minutes are added up.</p>
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class DriverAvailabilityService {

    private final DriverOnlineSessionRepository repository;

    @Value("${app.earnings.time-zone:Africa/Cairo}")
    private String timeZone;

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void recordOnline(UUID driverId) {
        try {
            if (driverId == null) {
                return;
            }
            if (repository.findFirstByDriverIdAndEndedAtIsNullOrderByStartedAtDesc(driverId).isPresent()) {
                return;
            }
            Instant now = Instant.now();
            repository.save(DriverOnlineSession.builder()
                    .driverId(driverId)
                    .startedAt(now)
                    .createdAt(now)
                    .build());
        } catch (Exception e) {
            log.warn("Could not record online session for driver {}: {}", driverId, e.toString());
        }
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void recordOffline(UUID driverId) {
        try {
            if (driverId == null) {
                return;
            }
            repository.findFirstByDriverIdAndEndedAtIsNullOrderByStartedAtDesc(driverId)
                    .ifPresent(session -> {
                        session.close(Instant.now());
                        repository.save(session);
                    });
        } catch (Exception e) {
            log.warn("Could not close online session for driver {}: {}", driverId, e.toString());
        }
    }

    /** Whole minutes the driver was online inside the requested dates, inclusive. */
    @Transactional(readOnly = true)
    public long onlineMinutes(UUID driverId, LocalDate from, LocalDate to) {
        ZoneId zone = ZoneId.of(timeZone == null || timeZone.isBlank() ? "Africa/Cairo" : timeZone);
        LocalDate resolvedTo = to != null ? to : LocalDate.now(zone);
        LocalDate resolvedFrom = from != null ? from : resolvedTo.withDayOfMonth(1);
        if (resolvedTo.isBefore(resolvedFrom)) {
            return 0L;
        }
        Instant windowFrom = resolvedFrom.atStartOfDay(zone).toInstant();
        Instant windowTo = resolvedTo.plusDays(1).atStartOfDay(zone).toInstant();
        Instant now = Instant.now();

        List<DriverOnlineSession> sessions = repository.findOverlapping(driverId, windowFrom, windowTo);
        long minutes = 0L;
        for (DriverOnlineSession session : sessions) {
            Instant start = session.getStartedAt();
            Instant end = session.getEndedAt() != null ? session.getEndedAt() : now;
            if (start == null || end == null || !end.isAfter(start)) {
                continue;
            }
            Instant clippedStart = start.isBefore(windowFrom) ? windowFrom : start;
            Instant clippedEnd = end.isAfter(windowTo) ? windowTo : end;
            if (clippedEnd.isAfter(clippedStart)) {
                minutes += Duration.between(clippedStart, clippedEnd).toMinutes();
            }
        }
        return minutes;
    }
}
