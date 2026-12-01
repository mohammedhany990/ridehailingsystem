package com.ridehailing.rideservice.service;

import com.ridehailing.rideservice.entity.DispatchOffer;
import com.ridehailing.rideservice.entity.DispatchOfferStatus;
import com.ridehailing.rideservice.entity.Ride;
import com.ridehailing.rideservice.entity.RideStatus;
import com.ridehailing.rideservice.event.RideEvent;
import com.ridehailing.rideservice.kafka.RideEventPublisher;
import com.ridehailing.rideservice.repository.DispatchOfferRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class DispatchServiceTest {

    @Mock DispatchOfferRepository dispatchOfferRepository;
    @Mock RideEventPublisher rideEventPublisher;

    @InjectMocks
    DispatchService dispatchService;

    private Ride ride() {
        return Ride.builder()
                .id(UUID.randomUUID())
                .riderId(UUID.randomUUID())
                .status(RideStatus.REQUESTED)
                .build();
    }

    @Test
    void createOffersStoresOneOfferPerDriverAndNotifiesEach() {
        Ride ride = ride();
        UUID driverA = UUID.randomUUID();
        UUID driverB = UUID.randomUUID();

        dispatchService.createOffers(ride, List.of(driverA, driverB));

        ArgumentCaptor<DispatchOffer> offerCaptor = ArgumentCaptor.forClass(DispatchOffer.class);
        verify(dispatchOfferRepository, times(2)).save(offerCaptor.capture());
        assertThat(offerCaptor.getAllValues())
                .extracting(DispatchOffer::getDriverId)
                .containsExactlyInAnyOrder(driverA, driverB);
        assertThat(offerCaptor.getAllValues())
                .allMatch(o -> o.getStatus() == DispatchOfferStatus.PENDING);

        ArgumentCaptor<RideEvent> eventCaptor = ArgumentCaptor.forClass(RideEvent.class);
        verify(rideEventPublisher, times(2)).publish(eventCaptor.capture());
        assertThat(eventCaptor.getAllValues())
                .allMatch(e -> "RIDE_OFFERED".equals(e.eventType()));
        assertThat(eventCaptor.getAllValues())
                .extracting(RideEvent::driverId)
                .containsExactlyInAnyOrder(driverA, driverB);
    }

    @Test
    void resolveOnAcceptMarksWinnerWonAndNotifiesLosers() {
        Ride ride = ride();
        UUID winner = UUID.randomUUID();
        UUID loser = UUID.randomUUID();
        DispatchOffer won = DispatchOffer.builder().ride(ride).driverId(winner).build();
        DispatchOffer lost = DispatchOffer.builder().ride(ride).driverId(loser).build();
        when(dispatchOfferRepository.findByRideIdAndStatus(ride.getId(), DispatchOfferStatus.PENDING))
                .thenReturn(List.of(won, lost));

        dispatchService.resolveOnAccept(ride, winner);

        assertThat(won.getStatus()).isEqualTo(DispatchOfferStatus.WON);
        assertThat(lost.getStatus()).isEqualTo(DispatchOfferStatus.LOST);
        assertThat(won.getResolvedAt()).isNotNull();

        ArgumentCaptor<RideEvent> eventCaptor = ArgumentCaptor.forClass(RideEvent.class);
        verify(rideEventPublisher).publish(eventCaptor.capture());
        assertThat(eventCaptor.getValue().eventType()).isEqualTo("RIDE_OFFER_CLOSED");
        assertThat(eventCaptor.getValue().driverId()).isEqualTo(loser);
    }

    @Test
    void closeAllExpiresEveryPendingOffer() {
        Ride ride = ride();
        UUID driver = UUID.randomUUID();
        DispatchOffer offer = DispatchOffer.builder().ride(ride).driverId(driver).build();
        when(dispatchOfferRepository.findByRideIdAndStatus(ride.getId(), DispatchOfferStatus.PENDING))
                .thenReturn(List.of(offer));

        dispatchService.closeAll(ride, DispatchOfferStatus.EXPIRED, "gone");

        assertThat(offer.getStatus()).isEqualTo(DispatchOfferStatus.EXPIRED);
        verify(rideEventPublisher).publish(argThat(e ->
                "RIDE_OFFER_CLOSED".equals(e.eventType()) && driver.equals(e.driverId())));
    }

    @Test
    void declineResolvesOnlyTheCallersPendingOffer() {
        Ride ride = ride();
        UUID decliner = UUID.randomUUID();
        UUID other = UUID.randomUUID();
        DispatchOffer mine = DispatchOffer.builder().ride(ride).driverId(decliner).build();
        DispatchOffer theirs = DispatchOffer.builder().ride(ride).driverId(other).build();
        when(dispatchOfferRepository.findByRideIdAndStatus(ride.getId(), DispatchOfferStatus.PENDING))
                .thenReturn(List.of(mine, theirs));

        assertThat(dispatchService.decline(ride.getId(), decliner)).isTrue();

        assertThat(mine.getStatus()).isEqualTo(DispatchOfferStatus.DECLINED);
        assertThat(theirs.getStatus()).isEqualTo(DispatchOfferStatus.PENDING);
        verify(dispatchOfferRepository).save(mine);
        verify(dispatchOfferRepository, never()).save(theirs);
    }

    @Test
    void declineWithoutPendingOfferChangesNothing() {
        Ride ride = ride();
        when(dispatchOfferRepository.findByRideIdAndStatus(ride.getId(), DispatchOfferStatus.PENDING))
                .thenReturn(List.of());

        assertThat(dispatchService.decline(ride.getId(), UUID.randomUUID())).isFalse();
        verify(dispatchOfferRepository, never()).save(any());
    }
}
