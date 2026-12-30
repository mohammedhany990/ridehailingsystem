package com.ridehailing.rideservice.service;

import com.ridehailing.rideservice.dto.BreadcrumbRequest;
import com.ridehailing.rideservice.entity.Ride;
import com.ridehailing.rideservice.entity.RideStatus;
import com.ridehailing.rideservice.entity.TripBreadcrumb;
import com.ridehailing.rideservice.exception.ForbiddenRideAccessException;
import com.ridehailing.rideservice.exception.RideNotFoundException;
import com.ridehailing.rideservice.repository.RideRepository;
import com.ridehailing.rideservice.repository.TripBreadcrumbRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class TripTrailAuthorizationTest {

    private RideRepository rideRepository;
    private TripBreadcrumbRepository breadcrumbRepository;
    private TripTrailService service;

    private UUID rider;
    private UUID driver;
    private UUID stranger;
    private Ride ride;

    @BeforeEach
    void setUp() {
        rideRepository = mock(RideRepository.class);
        breadcrumbRepository = mock(TripBreadcrumbRepository.class);
        service = new TripTrailService(rideRepository, breadcrumbRepository);
        rider = UUID.randomUUID();
        driver = UUID.randomUUID();
        stranger = UUID.randomUUID();
        ride = Ride.builder()
                .id(UUID.randomUUID()).riderId(rider).driverId(driver)
                .status(RideStatus.IN_PROGRESS).vehicleType("STANDARD").build();
        when(rideRepository.findById(ride.getId())).thenReturn(Optional.of(ride));
    }

    private BreadcrumbRequest point() {
        BreadcrumbRequest request = new BreadcrumbRequest();
        request.setLat(30.05);
        request.setLng(31.24);
        return request;
    }

    @Test
    void strangerCannotReadTheTrail() {
        assertThatThrownBy(() -> service.getTrail(ride.getId(), stranger))
                .isInstanceOf(RideNotFoundException.class);
    }

    @Test
    void riderCannotWriteBreadcrumbs() {
        assertThatThrownBy(() -> service.addBreadcrumb(ride.getId(), rider, point()))
                .isInstanceOf(ForbiddenRideAccessException.class);
        verify(breadcrumbRepository, never()).save(any(TripBreadcrumb.class));
    }

    @Test
    void strangerCannotWriteBreadcrumbs() {
        assertThatThrownBy(() -> service.addBreadcrumb(ride.getId(), stranger, point()))
                .isInstanceOf(ForbiddenRideAccessException.class);
        verify(breadcrumbRepository, never()).save(any(TripBreadcrumb.class));
    }

    @Test
    void driverWritesBreadcrumbsAndBothParticipantsReadTheTrail() {
        when(breadcrumbRepository.findByRideIdOrderByRecordedAtAsc(ride.getId()))
                .thenReturn(List.of(TripBreadcrumb.builder()
                        .ride(ride).lat(30.05).lng(31.24).recordedAt(Instant.now()).build()));

        service.addBreadcrumb(ride.getId(), driver, point());
        verify(breadcrumbRepository).save(any(TripBreadcrumb.class));

        assertThat(service.getTrail(ride.getId(), rider).getData().getPointCount()).isEqualTo(1);
        assertThat(service.getTrail(ride.getId(), driver).getData().getPointCount()).isEqualTo(1);
    }
}
