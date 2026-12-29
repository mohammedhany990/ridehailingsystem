package com.ridehailing.rideservice.service;

import com.ridehailing.rideservice.client.dto.RouteInfo;
import com.ridehailing.rideservice.client.dto.RouteResponse;
import com.ridehailing.rideservice.dto.CancelRideRequest;
import com.ridehailing.rideservice.dto.EndEarlyRequest;
import com.ridehailing.rideservice.entity.Fare;
import com.ridehailing.rideservice.entity.OutboxStatus;
import com.ridehailing.rideservice.entity.Ride;
import com.ridehailing.rideservice.entity.RideEventOutbox;
import com.ridehailing.rideservice.entity.RideStatus;
import com.ridehailing.rideservice.entity.TripBreadcrumb;
import com.ridehailing.rideservice.exception.RideCancellationNotAllowedException;
import com.ridehailing.rideservice.exception.ServiceUnavailableException;
import com.ridehailing.rideservice.kafka.RideEventPublisher;
import com.ridehailing.rideservice.mapper.RideMapper;
import com.ridehailing.rideservice.repository.DispatchOfferRepository;
import com.ridehailing.rideservice.repository.RideEventOutboxRepository;
import com.ridehailing.rideservice.repository.RideRepository;
import com.ridehailing.rideservice.repository.TripBreadcrumbRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyDouble;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class RideLifecycleTest {

    @Mock RideRemoteService rideRemoteService;
    @Mock RideRepository rideRepository;
    @Mock DispatchOfferRepository dispatchOfferRepository;
    @Mock RideMatchingService rideMatchingService;
    @Mock DispatchService dispatchService;
    @Mock FareCalculationService fareCalculationService;
    @Mock RideMapper rideMapper;
    @Mock RideEventPublisher rideEventPublisher;
    @Mock RideEventOutboxRepository rideEventOutboxRepository;
    @Mock TripBreadcrumbRepository tripBreadcrumbRepository;

    @InjectMocks
    RideService rideService;

    private Ride inProgressRide() {
        return Ride.builder()
                .id(UUID.randomUUID())
                .riderId(UUID.randomUUID())
                .driverId(UUID.randomUUID())
                .pickupLat(30.0).pickupLng(31.0)
                .dropoffLat(30.1).dropoffLng(31.1)
                .status(RideStatus.IN_PROGRESS)
                .startedAt(Instant.now().minus(12, ChronoUnit.MINUTES))
                .distanceKm(8.4)
                .negotiatedAmount(new BigDecimal("120.00"))
                .build();
    }

    @Test
    void refusesToCancelARideThatIsInProgress() {
        Ride ride = inProgressRide();
        when(rideRepository.findById(ride.getId())).thenReturn(Optional.of(ride));
        CancelRideRequest request = CancelRideRequest.builder().cancelledBy("RIDER").reason("changed my mind").build();

        assertThatThrownBy(() -> rideService.cancelRide(ride.getId(), ride.getRiderId(), request))
                .isInstanceOf(RideCancellationNotAllowedException.class)
                .hasMessageContaining("already started");

        assertThat(ride.getStatus()).isEqualTo(RideStatus.IN_PROGRESS);
        assertThat(ride.getCancellation()).isNull();
        verify(rideRepository, never()).save(any(Ride.class));
        verify(rideEventPublisher, never()).publish(any());
    }

    @Test
    void refusesToCancelARideThatIsInProgressAsTheDriver() {
        Ride ride = inProgressRide();
        when(rideRepository.findById(ride.getId())).thenReturn(Optional.of(ride));
        CancelRideRequest request = CancelRideRequest.builder().cancelledBy("DRIVER").reason("passenger issue").build();

        assertThatThrownBy(() -> rideService.cancelRide(ride.getId(), ride.getDriverId(), request))
                .isInstanceOf(RideCancellationNotAllowedException.class);
        assertThat(ride.getStatus()).isEqualTo(RideStatus.IN_PROGRESS);
        verify(rideRepository, never()).save(any(Ride.class));
    }

    @Test
    void stillCancelsARideThatHasNotStarted() {
        Ride ride = inProgressRide();
        ride.setStatus(RideStatus.ACCEPTED);
        ride.setStartedAt(null);
        when(rideRepository.findById(ride.getId())).thenReturn(Optional.of(ride));
        when(rideRepository.save(any(Ride.class))).thenAnswer(inv -> inv.getArgument(0));
        CancelRideRequest request = CancelRideRequest.builder().cancelledBy("RIDER").reason("changed my mind").build();

        rideService.cancelRide(ride.getId(), ride.getRiderId(), request);

        assertThat(ride.getStatus()).isEqualTo(RideStatus.CANCELLED);
        assertThat(ride.getCancellation().getCancelledBy()).isEqualTo("RIDER");
        verify(dispatchService).closeAll(eq(ride), any(), any());
    }

    @Test
    void completesWithTheRecordedDistanceWhenTheMapServiceIsDown() {
        Ride ride = inProgressRide();
        when(rideRepository.findById(ride.getId())).thenReturn(Optional.of(ride));
        when(rideRemoteService.getRoute(any()))
                .thenThrow(new ServiceUnavailableException("Map service is currently unavailable."));
        when(rideRepository.save(any(Ride.class))).thenAnswer(inv -> inv.getArgument(0));

        rideService.completeRide(ride.getId(), ride.getDriverId(), "Bearer token");

        assertThat(ride.getStatus()).isEqualTo(RideStatus.COMPLETED);
        assertThat(ride.getFare().getDistanceKm()).isEqualByComparingTo("8.4");
        assertThat(ride.getFare().getTotalAmount()).isEqualByComparingTo("120.00");
        assertThat(ride.getFare().getCurrency()).isEqualTo("EGP");
    }

    @Test
    void completesThroughThePricingServiceWithTheRecordedTripWhenTheMapServiceIsDown() {
        Ride ride = inProgressRide();
        ride.setNegotiatedAmount(null);
        Fare priced = Fare.builder()
                .ride(ride)
                .baseFare(new BigDecimal("10.00"))
                .distanceKm(new BigDecimal("8.400"))
                .surgeMultiplier(BigDecimal.ONE)
                .totalAmount(new BigDecimal("52.00"))
                .currency("EGP")
                .calculatedAt(Instant.now())
                .build();
        when(rideRepository.findById(ride.getId())).thenReturn(Optional.of(ride));
        when(rideRemoteService.getRoute(any()))
                .thenThrow(new ServiceUnavailableException("Map service is currently unavailable."));
        when(fareCalculationService.calculate(eq(ride), anyDouble(), anyDouble())).thenReturn(priced);
        when(rideRepository.save(any(Ride.class))).thenAnswer(inv -> inv.getArgument(0));

        rideService.completeRide(ride.getId(), ride.getDriverId(), "Bearer token");

        verify(fareCalculationService).calculate(ride, 8.4, 12.0);
        assertThat(ride.getFare().getTotalAmount()).isEqualByComparingTo("52.00");
    }

    @Test
    void queuesThePaymentEventEvenWhenTheDriverStatusCallFails() {
        Ride ride = inProgressRide();
        when(rideRepository.findById(ride.getId())).thenReturn(Optional.of(ride));
        when(rideRemoteService.getRoute(any())).thenReturn(RouteResponse.builder()
                .route(RouteInfo.builder().distanceKm(9.0).durationMinutes(14.0).build())
                .build());
        doThrow(new ServiceUnavailableException("Unable to update driver status."))
                .when(rideRemoteService).finishDriverRide(ride.getDriverId());
        when(rideRepository.save(any(Ride.class))).thenAnswer(inv -> inv.getArgument(0));

        rideService.completeRide(ride.getId(), ride.getDriverId(), "Bearer token");

        assertThat(ride.getStatus()).isEqualTo(RideStatus.COMPLETED);

        ArgumentCaptor<RideEventOutbox> captor = ArgumentCaptor.forClass(RideEventOutbox.class);
        verify(rideEventOutboxRepository).save(captor.capture());
        RideEventOutbox queued = captor.getValue();
        assertThat(queued.getEventType()).isEqualTo("RIDE_COMPLETED");
        assertThat(queued.getRideId()).isEqualTo(ride.getId());
        assertThat(queued.getRiderId()).isEqualTo(ride.getRiderId());
        assertThat(queued.getDriverId()).isEqualTo(ride.getDriverId());
        assertThat(queued.getFareAmount()).isEqualByComparingTo("120.00");
        assertThat(queued.getCurrency()).isEqualTo("EGP");
        assertThat(queued.getStatus()).isEqualTo(OutboxStatus.PENDING);
        verify(rideEventPublisher, never()).publish(any());
    }

    @Test
    void queuesThePaymentEventWhenTheDriverStatusCallSucceeds() {
        Ride ride = inProgressRide();
        when(rideRepository.findById(ride.getId())).thenReturn(Optional.of(ride));
        when(rideRemoteService.getRoute(any())).thenReturn(RouteResponse.builder()
                .route(RouteInfo.builder().distanceKm(9.0).durationMinutes(14.0).build())
                .build());
        when(rideRepository.save(any(Ride.class))).thenAnswer(inv -> inv.getArgument(0));

        rideService.completeRide(ride.getId(), ride.getDriverId(), "Bearer token");

        verify(rideRemoteService).finishDriverRide(ride.getDriverId());
        verify(rideEventOutboxRepository).save(any(RideEventOutbox.class));
    }

    private TripBreadcrumb point(Ride ride, double lat, double lng) {
        return TripBreadcrumb.builder().ride(ride).lat(lat).lng(lng).build();
    }

    @Test
    void endingTheTripEarlyChargesForTheDistanceActuallyTravelled() {
        Ride ride = inProgressRide();
        when(rideRepository.findById(ride.getId())).thenReturn(Optional.of(ride));
        when(tripBreadcrumbRepository.findByRideIdOrderByRecordedAtAsc(ride.getId()))
                .thenReturn(List.of(point(ride, 30.0, 31.0), point(ride, 30.01, 31.0), point(ride, 30.02, 31.0)));
        Fare priced = Fare.builder()
                .ride(ride)
                .baseFare(new BigDecimal("10.00"))
                .distanceKm(new BigDecimal("2.200"))
                .surgeMultiplier(BigDecimal.ONE)
                .totalAmount(new BigDecimal("35.00"))
                .currency("EGP")
                .calculatedAt(Instant.now())
                .build();
        when(fareCalculationService.calculate(eq(ride), anyDouble(), anyDouble())).thenReturn(priced);
        when(rideRepository.save(any(Ride.class))).thenAnswer(inv -> inv.getArgument(0));

        rideService.endEarly(ride.getId(), ride.getDriverId(),
                EndEarlyRequest.builder().reason("breakdown").build());

        assertThat(ride.getStatus()).isEqualTo(RideStatus.COMPLETED);
        assertThat(ride.isEndedEarly()).isTrue();
        assertThat(ride.getEndReason()).isEqualTo("BREAKDOWN");
        assertThat(ride.getFare().getTotalAmount()).isEqualByComparingTo("35.00");

        org.mockito.ArgumentCaptor<Double> distance = org.mockito.ArgumentCaptor.forClass(Double.class);
        verify(fareCalculationService).calculate(eq(ride), distance.capture(), anyDouble());
        assertThat(distance.getValue()).isCloseTo(2.22, org.assertj.core.data.Offset.offset(0.05));

        org.mockito.ArgumentCaptor<RideEventOutbox> queued = org.mockito.ArgumentCaptor.forClass(RideEventOutbox.class);
        verify(rideEventOutboxRepository).save(queued.capture());
        assertThat(queued.getValue().getEventType()).isEqualTo("RIDE_COMPLETED");
        assertThat(queued.getValue().getFareAmount()).isEqualByComparingTo("35.00");
        assertThat(queued.getValue().getStatus()).isEqualTo(OutboxStatus.PENDING);
    }

    @Test
    void endingEarlyFallsBackToTheMinimumFareWithoutBreadcrumbs() {
        org.springframework.test.util.ReflectionTestUtils.setField(rideService, "minimumFare", new BigDecimal("35.00"));
        Ride ride = inProgressRide();
        when(rideRepository.findById(ride.getId())).thenReturn(Optional.of(ride));
        when(tripBreadcrumbRepository.findByRideIdOrderByRecordedAtAsc(ride.getId())).thenReturn(List.of());
        Fare priced = Fare.builder()
                .ride(ride)
                .baseFare(new BigDecimal("10.00"))
                .distanceKm(BigDecimal.ZERO)
                .surgeMultiplier(BigDecimal.ONE)
                .totalAmount(new BigDecimal("10.00"))
                .currency("EGP")
                .calculatedAt(Instant.now())
                .build();
        when(fareCalculationService.calculate(eq(ride), anyDouble(), anyDouble())).thenReturn(priced);
        when(rideRepository.save(any(Ride.class))).thenAnswer(inv -> inv.getArgument(0));

        rideService.endEarly(ride.getId(), ride.getDriverId(), EndEarlyRequest.builder().reason("nonsense").build());

        assertThat(ride.getEndReason()).isEqualTo("OTHER");
        assertThat(ride.getFare().getTotalAmount()).isEqualByComparingTo("35.00");
    }

    @Test
    void onlyTheAssignedDriverCanEndATripEarly() {
        Ride ride = inProgressRide();
        when(rideRepository.findById(ride.getId())).thenReturn(Optional.of(ride));

        assertThatThrownBy(() -> rideService.endEarly(ride.getId(), ride.getRiderId(), new EndEarlyRequest()))
                .isInstanceOf(com.ridehailing.rideservice.exception.ForbiddenRideAccessException.class);
        assertThat(ride.getStatus()).isEqualTo(RideStatus.IN_PROGRESS);
    }

    @Test
    void aTripThatHasNotStartedCannotBeEndedEarly() {
        Ride ride = inProgressRide();
        ride.setStatus(RideStatus.ACCEPTED);
        when(rideRepository.findById(ride.getId())).thenReturn(Optional.of(ride));

        assertThatThrownBy(() -> rideService.endEarly(ride.getId(), ride.getDriverId(), new EndEarlyRequest()))
                .isInstanceOf(com.ridehailing.rideservice.exception.InvalidRideStateException.class);
        verify(rideRepository, never()).save(any(Ride.class));
    }
}
