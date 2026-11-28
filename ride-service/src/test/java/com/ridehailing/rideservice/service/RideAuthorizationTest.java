package com.ridehailing.rideservice.service;

import com.ridehailing.rideservice.dto.AcceptRideRequest;
import com.ridehailing.rideservice.dto.CancelRideRequest;
import com.ridehailing.rideservice.entity.Ride;
import com.ridehailing.rideservice.entity.RideStatus;
import com.ridehailing.rideservice.exception.ForbiddenRideAccessException;
import com.ridehailing.rideservice.exception.RideNotFoundException;
import com.ridehailing.rideservice.mapper.RideMapper;
import com.ridehailing.rideservice.repository.RideRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.lenient;

@ExtendWith(MockitoExtension.class)
class RideAuthorizationTest {

    @Mock
    RideRepository rideRepository;
    @Mock
    RideMapper rideMapper;
    @Mock
    RideMatchingService rideMatchingService;
    @Mock
    RideRemoteService rideRemoteService;
    @Mock
    com.ridehailing.rideservice.kafka.RideEventPublisher rideEventPublisher;

    @InjectMocks
    RideService service;

    UUID rider = UUID.randomUUID();
    UUID driver = UUID.randomUUID();
    UUID stranger = UUID.randomUUID();
    Ride ride;

    @BeforeEach
    void setUp() {
        ride = Ride.builder()
                .id(UUID.randomUUID()).riderId(rider).driverId(driver)
                .pickupLat(30.0).pickupLng(31.0).dropoffLat(30.1).dropoffLng(31.1)
                .status(RideStatus.ACCEPTED).vehicleType("STANDARD").build();
        lenient().when(rideRepository.findById(ride.getId())).thenReturn(Optional.of(ride));
        lenient().when(rideRepository.findByIdWithDetails(ride.getId())).thenReturn(Optional.of(ride));
    }

    @Test
    void strangerCannotReadSomeoneElsesRide() {
        assertThatThrownBy(() -> service.getRide(ride.getId(), stranger)).isInstanceOf(RideNotFoundException.class);
    }

    @Test
    void strangerCannotStartOrCompleteARide() {
        assertThatThrownBy(() -> service.startRide(ride.getId(), stranger, "Bearer x"))
                .isInstanceOf(ForbiddenRideAccessException.class);
        assertThatThrownBy(() -> service.completeRide(ride.getId(), stranger, "Bearer x"))
                .isInstanceOf(ForbiddenRideAccessException.class);
    }

    @Test
    void riderCannotStartTheirOwnRideAsDriver() {
        assertThatThrownBy(() -> service.startRide(ride.getId(), rider, "Bearer x"))
                .isInstanceOf(ForbiddenRideAccessException.class);
    }

    @Test
    void strangerCannotCancelARide() {
        CancelRideRequest request = new CancelRideRequest();
        request.setCancelledBy("RIDER");
        request.setReason("x");
        assertThatThrownBy(() -> service.cancelRide(ride.getId(), stranger, request))
                .isInstanceOf(ForbiddenRideAccessException.class);
    }

    @Test
    void cannotAcceptAsAnotherDriver() {
        AcceptRideRequest request = new AcceptRideRequest();
        request.setDriverId(driver);
        assertThatThrownBy(() -> service.acceptRide(ride.getId(), stranger, request))
                .isInstanceOf(ForbiddenRideAccessException.class);
    }
}
