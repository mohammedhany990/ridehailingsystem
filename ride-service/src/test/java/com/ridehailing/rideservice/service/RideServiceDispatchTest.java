package com.ridehailing.rideservice.service;

import com.ridehailing.rideservice.dto.AcceptRideRequest;
import com.ridehailing.rideservice.dto.RideRequest;
import com.ridehailing.rideservice.entity.DispatchOffer;
import com.ridehailing.rideservice.entity.DispatchOfferStatus;
import com.ridehailing.rideservice.entity.Ride;
import com.ridehailing.rideservice.entity.RideStatus;
import com.ridehailing.rideservice.event.RideEvent;
import com.ridehailing.rideservice.exception.ForbiddenRideAccessException;
import com.ridehailing.rideservice.kafka.RideEventPublisher;
import com.ridehailing.rideservice.repository.DispatchOfferRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class RideServiceDispatchTest {

    @Mock RideRemoteService rideRemoteService;
    @Mock com.ridehailing.rideservice.repository.RideRepository rideRepository;
    @Mock DispatchOfferRepository dispatchOfferRepository;
    @Mock RideMatchingService rideMatchingService;
    @Mock DispatchService dispatchService;
    @Mock FareCalculationService fareCalculationService;
    @Mock RideEventPublisher rideEventPublisher;
    @Mock RideOfferDetailsService rideOfferDetailsService;
    @Mock com.ridehailing.rideservice.mapper.RideMapper rideMapper;

    @InjectMocks
    RideService rideService;

    private RideRequest rideRequest() {
        RideRequest request = new RideRequest();
        request.setPickupLat(30.0);
        request.setPickupLng(31.0);
        request.setDropoffLat(30.1);
        request.setDropoffLng(31.1);
        request.setSearchRadiusKm(10.0);
        request.setVehicleType("STANDARD");
        return request;
    }

    @Test
    void requestRideOffersEveryNearbyDriverWithoutAssigningOne() {
        UUID rider = UUID.randomUUID();
        UUID driverA = UUID.randomUUID();
        UUID driverB = UUID.randomUUID();
        when(rideMatchingService.findNearbyDrivers(anyDouble(), anyDouble(), anyDouble(), anyString(), anyInt(), anyString()))
                .thenReturn(List.of(driverA, driverB));
        when(rideRepository.saveAndFlush(any(Ride.class))).thenAnswer(inv -> inv.getArgument(0));

        rideService.requestRide(rider, rideRequest(), "Bearer token");

        ArgumentCaptor<Ride> rideCaptor = ArgumentCaptor.forClass(Ride.class);
        verify(rideRepository).saveAndFlush(rideCaptor.capture());
        assertThat(rideCaptor.getValue().getDriverId()).isNull();
        assertThat(rideCaptor.getValue().getStatus()).isEqualTo(RideStatus.REQUESTED);

        verify(dispatchService).createOffers(any(Ride.class), eq(List.of(driverA, driverB)));

        ArgumentCaptor<RideEvent> eventCaptor = ArgumentCaptor.forClass(RideEvent.class);
        verify(rideEventPublisher).publish(eventCaptor.capture());
        assertThat(eventCaptor.getValue().eventType()).isEqualTo("RIDE_REQUESTED");
        assertThat(eventCaptor.getValue().driverId()).isNull();
    }

    @Test
    void acceptRideRejectsDriverWithoutPendingOffer() {
        UUID rideId = UUID.randomUUID();
        UUID driver = UUID.randomUUID();
        Ride ride = Ride.builder()
                .id(rideId)
                .riderId(UUID.randomUUID())
                .status(RideStatus.REQUESTED)
                .build();
        when(rideRepository.findById(rideId)).thenReturn(Optional.of(ride));
        when(dispatchService.isOffered(rideId, driver)).thenReturn(false);

        AcceptRideRequest request = new AcceptRideRequest();
        request.setDriverId(driver);

        assertThatThrownBy(() -> rideService.acceptRide(rideId, driver, request))
                .isInstanceOf(ForbiddenRideAccessException.class);

        verify(rideRepository, never()).claimForDriver(any(), any(), any());
    }

    @Test
    void acceptRideResolvesOffersAfterWinningClaim() {
        UUID rideId = UUID.randomUUID();
        UUID driver = UUID.randomUUID();
        Ride ride = Ride.builder()
                .id(rideId)
                .riderId(UUID.randomUUID())
                .status(RideStatus.REQUESTED)
                .build();
        when(rideRepository.findById(rideId)).thenReturn(Optional.of(ride));
        when(dispatchService.isOffered(rideId, driver)).thenReturn(true);
        when(rideRepository.existsByDriverIdAndStatusIn(eq(driver), any())).thenReturn(false);
        when(rideRepository.claimForDriver(eq(rideId), eq(driver), any(Instant.class))).thenReturn(1);

        AcceptRideRequest request = new AcceptRideRequest();
        request.setDriverId(driver);

        rideService.acceptRide(rideId, driver, request);

        verify(dispatchService).resolveOnAccept(any(Ride.class), eq(driver));
        verify(rideEventPublisher).publish(argThat(e -> "RIDE_ACCEPTED".equals(e.eventType())));
    }

    @Test
    void declineRideRejectsDriverWithoutPendingOffer() {
        UUID rideId = UUID.randomUUID();
        UUID driver = UUID.randomUUID();
        Ride ride = Ride.builder().id(rideId).riderId(UUID.randomUUID()).status(RideStatus.REQUESTED).build();
        when(rideRepository.findById(rideId)).thenReturn(Optional.of(ride));
        when(dispatchService.decline(rideId, driver)).thenReturn(false);

        assertThatThrownBy(() -> rideService.declineRide(rideId, driver, "Bearer t"))
                .isInstanceOf(com.ridehailing.rideservice.exception.InvalidRideStateException.class);
        verify(dispatchService, never()).createOffers(any(), any());
    }

    @Test
    void declineWithOtherPendingOffersDoesNotSearchAgain() {
        UUID rideId = UUID.randomUUID();
        UUID driver = UUID.randomUUID();
        Ride ride = Ride.builder().id(rideId).riderId(UUID.randomUUID()).status(RideStatus.REQUESTED).build();
        when(rideRepository.findById(rideId)).thenReturn(Optional.of(ride));
        when(dispatchService.decline(rideId, driver)).thenReturn(true);
        when(dispatchService.hasPendingOffers(rideId)).thenReturn(true);

        rideService.declineRide(rideId, driver, "Bearer t");

        verifyNoInteractions(rideMatchingService);
        assertThat(ride.getStatus()).isEqualTo(RideStatus.REQUESTED);
    }

    @Test
    void lastDeclineOffersTheRideToNewDriversOnly() {
        UUID rideId = UUID.randomUUID();
        UUID decliner = UUID.randomUUID();
        UUID fresh = UUID.randomUUID();
        Ride ride = Ride.builder().id(rideId).riderId(UUID.randomUUID()).status(RideStatus.REQUESTED)
                .pickupLat(30.0).pickupLng(31.0).vehicleType("STANDARD").build();
        when(rideRepository.findById(rideId)).thenReturn(Optional.of(ride));
        when(dispatchService.decline(rideId, decliner)).thenReturn(true);
        when(dispatchService.hasPendingOffers(rideId)).thenReturn(false);
        when(rideMatchingService.findNearbyDrivers(anyDouble(), anyDouble(), anyDouble(), anyString(), anyInt(), anyString()))
                .thenReturn(List.of(decliner, fresh));
        when(dispatchService.alreadyOffered(rideId, decliner)).thenReturn(true);
        when(dispatchService.alreadyOffered(rideId, fresh)).thenReturn(false);

        org.springframework.test.util.ReflectionTestUtils.setField(rideService, "dispatchBatchSize", 5);

        rideService.declineRide(rideId, decliner, "Bearer t");

        verify(dispatchService).createOffers(ride, List.of(fresh));
    }

    private Ride rideWith(RideStatus status, UUID rider, UUID driver) {
        return Ride.builder().id(UUID.randomUUID()).riderId(rider).driverId(driver).status(status).build();
    }

    private com.ridehailing.rideservice.dto.CancelRideRequest cancelRequest() {
        com.ridehailing.rideservice.dto.CancelRideRequest r = new com.ridehailing.rideservice.dto.CancelRideRequest();
        r.setReason("test");
        return r;
    }

    @Test
    void cancellingAnInProgressRideIsRefused() {
        UUID rider = UUID.randomUUID();
        UUID driver = UUID.randomUUID();
        Ride ride = rideWith(RideStatus.IN_PROGRESS, rider, driver);
        when(rideRepository.findById(ride.getId())).thenReturn(Optional.of(ride));

        assertThatThrownBy(() -> rideService.cancelRide(ride.getId(), rider, cancelRequest()))
                .isInstanceOf(com.ridehailing.rideservice.exception.RideCancellationNotAllowedException.class);

        assertThat(ride.getStatus()).isEqualTo(RideStatus.IN_PROGRESS);
        verify(rideRemoteService, never()).releaseDriver(any());
        verify(rideRepository, never()).save(any(Ride.class));
    }

    @Test
    void cancellingAnAcceptedRideDoesNotTouchTheDriverStatus() {
        UUID rider = UUID.randomUUID();
        UUID driver = UUID.randomUUID();
        Ride ride = rideWith(RideStatus.ACCEPTED, rider, driver);
        when(rideRepository.findById(ride.getId())).thenReturn(Optional.of(ride));
        when(rideRepository.save(any(Ride.class))).thenAnswer(inv -> inv.getArgument(0));

        rideService.cancelRide(ride.getId(), driver, cancelRequest());

        verify(rideRemoteService, never()).releaseDriver(any());
    }

    @Test
    void theDriverCannotCancelAnInProgressRideEither() {
        UUID rider = UUID.randomUUID();
        UUID driver = UUID.randomUUID();
        Ride ride = rideWith(RideStatus.IN_PROGRESS, rider, driver);
        when(rideRepository.findById(ride.getId())).thenReturn(Optional.of(ride));

        assertThatThrownBy(() -> rideService.cancelRide(ride.getId(), driver, cancelRequest()))
                .isInstanceOf(com.ridehailing.rideservice.exception.RideCancellationNotAllowedException.class);

        assertThat(ride.getStatus()).isEqualTo(RideStatus.IN_PROGRESS);
        verify(rideRemoteService, never()).releaseDriver(any());
    }
}
