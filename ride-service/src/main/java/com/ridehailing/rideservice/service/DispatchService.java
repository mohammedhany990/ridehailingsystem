package com.ridehailing.rideservice.service;

import com.ridehailing.rideservice.entity.DispatchOffer;
import com.ridehailing.rideservice.entity.DispatchOfferStatus;
import com.ridehailing.rideservice.entity.Ride;
import com.ridehailing.rideservice.event.RideEvent;
import com.ridehailing.rideservice.kafka.RideEventPublisher;
import com.ridehailing.rideservice.repository.DispatchOfferRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class DispatchService {

    private final DispatchOfferRepository dispatchOfferRepository;
    private final RideEventPublisher rideEventPublisher;

    public void createOffers(Ride ride, List<UUID> driverIds) {
        for (UUID driverId : driverIds) {
            dispatchOfferRepository.save(DispatchOffer.builder()
                    .ride(ride)
                    .driverId(driverId)
                    .build());
            rideEventPublisher.publish(RideEvent.of(
                    "RIDE_OFFERED", ride.getId(), ride.getRiderId(), driverId, null));
        }
    }

    public boolean decline(UUID rideId, UUID driverId) {
        List<DispatchOffer> pending = dispatchOfferRepository.findByRideIdAndStatus(rideId, DispatchOfferStatus.PENDING);
        for (DispatchOffer offer : pending) {
            if (offer.getDriverId().equals(driverId)) {
                offer.resolve(DispatchOfferStatus.DECLINED);
                dispatchOfferRepository.save(offer);
                return true;
            }
        }
        return false;
    }

    public boolean hasPendingOffers(UUID rideId) {
        return dispatchOfferRepository.existsByRideIdAndStatus(rideId, DispatchOfferStatus.PENDING);
    }

    public boolean alreadyOffered(UUID rideId, UUID driverId) {
        return dispatchOfferRepository.existsByRideIdAndDriverId(rideId, driverId);
    }

    public boolean isOffered(UUID rideId, UUID driverId) {
        return dispatchOfferRepository.existsByRideIdAndDriverIdAndStatus(
                rideId, driverId, DispatchOfferStatus.PENDING);
    }

    public void notifyOfferedDrivers(Ride ride, String eventType, String reason) {
        List<DispatchOffer> pending = dispatchOfferRepository.findByRideIdAndStatus(
                ride.getId(), DispatchOfferStatus.PENDING);
        for (DispatchOffer offer : pending) {
            rideEventPublisher.publish(RideEvent.of(
                    eventType, ride.getId(), ride.getRiderId(), offer.getDriverId(), reason));
        }
    }

    public void resolveOnAccept(Ride ride, UUID winnerDriverId) {
        List<DispatchOffer> pending = dispatchOfferRepository.findByRideIdAndStatus(
                ride.getId(), DispatchOfferStatus.PENDING);
        for (DispatchOffer offer : pending) {
            if (offer.getDriverId().equals(winnerDriverId)) {
                offer.resolve(DispatchOfferStatus.WON);
            } else {
                offer.resolve(DispatchOfferStatus.LOST);
                rideEventPublisher.publish(RideEvent.of(
                        "RIDE_OFFER_CLOSED", ride.getId(), ride.getRiderId(), offer.getDriverId(),
                        "Another driver accepted this request"));
            }
            dispatchOfferRepository.save(offer);
        }
    }

    public void closeAll(Ride ride, DispatchOfferStatus outcome, String reason) {
        List<DispatchOffer> pending = dispatchOfferRepository.findByRideIdAndStatus(
                ride.getId(), DispatchOfferStatus.PENDING);
        for (DispatchOffer offer : pending) {
            offer.resolve(outcome);
            dispatchOfferRepository.save(offer);
            rideEventPublisher.publish(RideEvent.of(
                    "RIDE_OFFER_CLOSED", ride.getId(), ride.getRiderId(), offer.getDriverId(), reason));
        }
    }
}
