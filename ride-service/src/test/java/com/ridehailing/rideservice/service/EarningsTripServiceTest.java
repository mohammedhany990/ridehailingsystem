package com.ridehailing.rideservice.service;

import com.ridehailing.rideservice.dto.DriverTripFactResponse;
import com.ridehailing.rideservice.entity.Ride;
import com.ridehailing.rideservice.entity.RideCancellation;
import com.ridehailing.rideservice.entity.RideStatus;
import com.ridehailing.rideservice.repository.RideRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class EarningsTripServiceTest {

    @Mock private RideRepository rideRepository;
    @InjectMocks private EarningsTripService service;

    @Test
    void readsAWindowWideEnoughForAnyTimeZoneAndReportsWhatHappened() {
        UUID driverId = UUID.randomUUID();
        Instant completedAt = Instant.parse("2026-12-28T18:30:00Z");
        Ride completed = Ride.builder()
                .id(UUID.randomUUID())
                .driverId(driverId)
                .status(RideStatus.COMPLETED)
                .requestedAt(completedAt.minusSeconds(3600))
                .startedAt(completedAt.minusSeconds(1800))
                .completedAt(completedAt)
                .distanceKm(9.4)
                .pickupLat(30.0)
                .pickupLng(31.0)
                .dropoffLat(30.2)
                .dropoffLng(31.2)
                .build();
        Ride cancelled = Ride.builder()
                .id(UUID.randomUUID())
                .driverId(driverId)
                .status(RideStatus.CANCELLED)
                .requestedAt(completedAt.minusSeconds(7200))
                .build();
        cancelled.setCancellation(RideCancellation.builder()
                .ride(cancelled)
                .cancelledBy("DRIVER")
                .cancelledAt(completedAt.minusSeconds(7000))
                .build());

        when(rideRepository.findDriverTripsForEarnings(eq(driverId), any(), any()))
                .thenReturn(List.of(completed, cancelled));

        List<DriverTripFactResponse> facts = service.tripsForDriver(
                driverId, LocalDate.of(2026, 12, 28), LocalDate.of(2026, 12, 28));

        assertEquals(2, facts.size());
        assertEquals("COMPLETED", facts.get(0).status());
        assertEquals(9.4, facts.get(0).distanceKm());
        assertEquals("DRIVER", facts.get(1).cancelledBy());

        ArgumentCaptor<Instant> from = ArgumentCaptor.forClass(Instant.class);
        ArgumentCaptor<Instant> to = ArgumentCaptor.forClass(Instant.class);
        org.mockito.Mockito.verify(rideRepository).findDriverTripsForEarnings(eq(driverId), from.capture(), to.capture());
        assertEquals(Instant.parse("2026-12-27T00:00:00Z"), from.getValue());
        assertEquals(Instant.parse("2026-12-30T00:00:00Z"), to.getValue());
    }
}
