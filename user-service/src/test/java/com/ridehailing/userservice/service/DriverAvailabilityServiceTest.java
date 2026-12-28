package com.ridehailing.userservice.service;

import com.ridehailing.userservice.entity.DriverOnlineSession;
import com.ridehailing.userservice.repository.DriverOnlineSessionRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;

/**
 * Online time is clipped to the requested window before it is added up, so a session that
 * runs across midnight cannot inflate either day.
 */
@ExtendWith(MockitoExtension.class)
class DriverAvailabilityServiceTest {

    private static final UUID DRIVER = UUID.randomUUID();
    private static final LocalDate DAY = LocalDate.of(2026, 12, 28);

    @Mock private DriverOnlineSessionRepository repository;
    private DriverAvailabilityService service;

    @BeforeEach
    void setUp() {
        service = new DriverAvailabilityService(repository);
        ReflectionTestUtils.setField(service, "timeZone", "Africa/Cairo");
    }

    @Test
    void aSessionInsideOneDayCountsInFull() {
        when(repository.findOverlapping(eq(DRIVER), any(), any())).thenReturn(List.of(
                session(Instant.parse("2026-12-28T08:00:00Z"), Instant.parse("2026-12-28T10:30:00Z"))));

        assertEquals(150L, service.onlineMinutes(DRIVER, DAY, DAY));
    }

    @Test
    void aSessionThatStartsTheDayBeforeCountsOnlyThePartInsideTheDay() {
        // Cairo is UTC+2, so the 28th starts at 2026-12-27T22:00Z.
        when(repository.findOverlapping(eq(DRIVER), any(), any())).thenReturn(List.of(
                session(Instant.parse("2026-12-27T20:00:00Z"), Instant.parse("2026-12-27T23:00:00Z"))));

        assertEquals(60L, service.onlineMinutes(DRIVER, DAY, DAY));
    }

    @Test
    void twoSessionsOnTheSameDayAreAddedTogether() {
        when(repository.findOverlapping(eq(DRIVER), any(), any())).thenReturn(List.of(
                session(Instant.parse("2026-12-28T06:00:00Z"), Instant.parse("2026-12-28T07:00:00Z")),
                session(Instant.parse("2026-12-28T15:00:00Z"), Instant.parse("2026-12-28T16:15:00Z"))));

        assertEquals(135L, service.onlineMinutes(DRIVER, DAY, DAY));
    }

    @Test
    void noSessionsMeansNoOnlineMinutes() {
        when(repository.findOverlapping(eq(DRIVER), any(), any())).thenReturn(List.of());

        assertEquals(0L, service.onlineMinutes(DRIVER, DAY, DAY));
    }

    private static DriverOnlineSession session(Instant start, Instant end) {
        return DriverOnlineSession.builder()
                .id(UUID.randomUUID())
                .driverId(DRIVER)
                .startedAt(start)
                .endedAt(end)
                .createdAt(start)
                .build();
    }
}
