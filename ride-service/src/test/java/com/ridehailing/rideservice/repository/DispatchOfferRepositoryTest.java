package com.ridehailing.rideservice.repository;

import com.ridehailing.rideservice.entity.DispatchOffer;
import com.ridehailing.rideservice.entity.DispatchOfferStatus;
import com.ridehailing.rideservice.entity.Ride;
import com.ridehailing.rideservice.entity.RideStatus;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.jdbc.AutoConfigureTestDatabase;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.test.context.TestPropertySource;

import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.ANY)
@TestPropertySource(properties = {
        "feign.client.config.location-service.url=http://localhost:1",
        "feign.client.config.map-service.url=http://localhost:1",
        "feign.client.config.pricing-service.url=http://localhost:1",
        "feign.client.config.user-service.url=http://localhost:1",
        "eureka.client.enabled=false",
        "spring.flyway.enabled=false",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.datasource.url=jdbc:h2:mem:dispatch;DB_CLOSE_DELAY=-1;MODE=PostgreSQL"
})
class DispatchOfferRepositoryTest {

    @Autowired
    RideRepository rideRepository;

    @Autowired
    DispatchOfferRepository dispatchOfferRepository;

    private Ride newRide() {
        return rideRepository.save(Ride.builder()
                .riderId(UUID.randomUUID())
                .pickupLat(30.0).pickupLng(31.0)
                .dropoffLat(30.1).dropoffLng(31.1)
                .status(RideStatus.REQUESTED)
                .vehicleType("STANDARD")
                .build());
    }

    @Test
    void pendingRideIsVisibleToEveryOfferedDriver() {
        Ride ride = newRide();
        UUID driverA = UUID.randomUUID();
        UUID driverB = UUID.randomUUID();
        UUID stranger = UUID.randomUUID();

        dispatchOfferRepository.save(DispatchOffer.builder().ride(ride).driverId(driverA).build());
        dispatchOfferRepository.save(DispatchOffer.builder().ride(ride).driverId(driverB).build());

        List<Ride> forA = dispatchOfferRepository.findPendingRidesForDriver(driverA);
        List<Ride> forB = dispatchOfferRepository.findPendingRidesForDriver(driverB);
        List<Ride> forStranger = dispatchOfferRepository.findPendingRidesForDriver(stranger);

        assertThat(forA).extracting(Ride::getId).containsExactly(ride.getId());
        assertThat(forB).extracting(Ride::getId).containsExactly(ride.getId());
        assertThat(forStranger).isEmpty();
        assertThat(dispatchOfferRepository.existsByRideIdAndDriverIdAndStatus(
                ride.getId(), driverA, DispatchOfferStatus.PENDING)).isTrue();
    }

    @Test
    void resolvedOffersDisappearFromPendingQueries() {
        Ride ride = newRide();
        UUID winner = UUID.randomUUID();
        UUID loser = UUID.randomUUID();

        DispatchOffer won = dispatchOfferRepository.save(
                DispatchOffer.builder().ride(ride).driverId(winner).build());
        DispatchOffer lost = dispatchOfferRepository.save(
                DispatchOffer.builder().ride(ride).driverId(loser).build());

        won.resolve(DispatchOfferStatus.WON);
        lost.resolve(DispatchOfferStatus.LOST);
        dispatchOfferRepository.save(won);
        dispatchOfferRepository.save(lost);

        assertThat(dispatchOfferRepository.findPendingRidesForDriver(winner)).isEmpty();
        assertThat(dispatchOfferRepository.findPendingRidesForDriver(loser)).isEmpty();
        assertThat(dispatchOfferRepository.findByRideIdAndStatus(ride.getId(), DispatchOfferStatus.PENDING))
                .isEmpty();
        assertThat(dispatchOfferRepository.findByRideIdAndStatus(ride.getId(), DispatchOfferStatus.WON))
                .hasSize(1);
        assertThat(dispatchOfferRepository.findByRideIdAndStatus(ride.getId(), DispatchOfferStatus.LOST))
                .hasSize(1);
    }

    @Test
    void offersForCancelledRidesAreNotPending() {
        Ride ride = newRide();
        UUID driver = UUID.randomUUID();
        dispatchOfferRepository.save(DispatchOffer.builder().ride(ride).driverId(driver).build());

        ride.cancel("RIDER", "changed my mind");
        rideRepository.save(ride);

        assertThat(dispatchOfferRepository.findPendingRidesForDriver(driver)).isEmpty();
    }

    @Test
    void declinedOfferHidesTheRideFromThatDriverOnlyAndKeepsItForOthers() {
        Ride ride = newRide();
        UUID decliner = UUID.randomUUID();
        UUID other = UUID.randomUUID();
        DispatchOffer declined = dispatchOfferRepository.save(DispatchOffer.builder().ride(ride).driverId(decliner).build());
        dispatchOfferRepository.save(DispatchOffer.builder().ride(ride).driverId(other).build());

        declined.resolve(DispatchOfferStatus.DECLINED);
        dispatchOfferRepository.save(declined);

        assertThat(dispatchOfferRepository.findPendingRidesForDriver(decliner)).isEmpty();
        assertThat(dispatchOfferRepository.findPendingRidesForDriver(other)).extracting(Ride::getId).containsExactly(ride.getId());
        assertThat(dispatchOfferRepository.existsByRideIdAndDriverId(ride.getId(), decliner)).isTrue();
        assertThat(dispatchOfferRepository.existsByRideIdAndStatus(ride.getId(), DispatchOfferStatus.PENDING)).isTrue();
    }
}
