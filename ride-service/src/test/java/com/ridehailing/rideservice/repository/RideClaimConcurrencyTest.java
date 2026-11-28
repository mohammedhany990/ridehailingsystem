package com.ridehailing.rideservice.repository;

import com.ridehailing.rideservice.entity.Ride;
import com.ridehailing.rideservice.entity.RideStatus;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.jdbc.AutoConfigureTestDatabase;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.test.context.TestPropertySource;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;

@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.ANY)
@TestPropertySource(properties = {
        "feign.client.config.location-service.url=http://localhost:1",
        "feign.client.config.map-service.url=http://localhost:1",
        "feign.client.config.pricing-service.url=http://localhost:1",
        "feign.client.config.user-service.url=http://localhost:1",
        "eureka.client.enabled=false",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.datasource.url=jdbc:h2:mem:claim;DB_CLOSE_DELAY=-1;MODE=PostgreSQL"
})
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class RideClaimConcurrencyTest {

    @Autowired
    RideRepository rideRepository;

    @Autowired
    PlatformTransactionManager txManager;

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
    void exactlyOneOfManyConcurrentDriversClaimsTheRide() throws Exception {
        Ride ride = newRide();
        int drivers = 32;
        ExecutorService pool = Executors.newFixedThreadPool(drivers);
        CountDownLatch ready = new CountDownLatch(drivers);
        CountDownLatch go = new CountDownLatch(1);
        TransactionTemplate tx = new TransactionTemplate(txManager);
        List<UUID> ids = new ArrayList<>();
        List<Future<Integer>> results = new ArrayList<>();
        for (int i = 0; i < drivers; i++) {
            UUID driverId = UUID.randomUUID();
            ids.add(driverId);
            results.add(pool.submit(() -> {
                ready.countDown();
                go.await();
                return tx.execute(s -> rideRepository.claimForDriver(ride.getId(), driverId, Instant.now()));
            }));
        }
        ready.await();
        go.countDown();
        int winners = 0;
        for (Future<Integer> f : results) {
            winners += f.get(30, TimeUnit.SECONDS);
        }
        pool.shutdown();
        assertThat(pool.awaitTermination(10, TimeUnit.SECONDS)).isTrue();

        assertThat(winners).isEqualTo(1);
        Ride stored = rideRepository.findById(ride.getId()).orElseThrow();
        assertThat(stored.getStatus()).isEqualTo(RideStatus.ACCEPTED);
        assertThat(ids).contains(stored.getDriverId());
        assertThat(stored.getVersion()).isEqualTo(1L);
    }

    @Test
    void claimDoesNothingOnAnAlreadyAcceptedRide() {
        Ride ride = newRide();
        UUID first = UUID.randomUUID();
        assertThat(rideRepository.claimForDriver(ride.getId(), first, Instant.now())).isEqualTo(1);
        assertThat(rideRepository.claimForDriver(ride.getId(), UUID.randomUUID(), Instant.now())).isZero();
        assertThat(rideRepository.findById(ride.getId()).orElseThrow().getDriverId()).isEqualTo(first);
    }

    @Test
    void aRiderCanHaveOnlyOneActiveRideEvenUnderConcurrentRequests() throws Exception {
        UUID rider = UUID.randomUUID();
        int threads = 16;
        ExecutorService pool = Executors.newFixedThreadPool(threads);
        CountDownLatch ready = new CountDownLatch(threads);
        CountDownLatch go = new CountDownLatch(1);
        List<Future<Boolean>> results = new ArrayList<>();
        for (int i = 0; i < threads; i++) {
            results.add(pool.submit(() -> {
                ready.countDown();
                go.await();
                try {
                    rideRepository.saveAndFlush(Ride.builder()
                            .riderId(rider).activeRiderKey(rider)
                            .pickupLat(30.0).pickupLng(31.0).dropoffLat(30.1).dropoffLng(31.1)
                            .status(RideStatus.REQUESTED).vehicleType("STANDARD").build());
                    return true;
                } catch (org.springframework.dao.DataIntegrityViolationException e) {
                    return false;
                }
            }));
        }
        ready.await();
        go.countDown();
        int created = 0;
        for (Future<Boolean> f : results) {
            if (f.get(30, TimeUnit.SECONDS)) {
                created++;
            }
        }
        pool.shutdown();
        assertThat(pool.awaitTermination(10, TimeUnit.SECONDS)).isTrue();
        assertThat(created).isEqualTo(1);

        Ride active = rideRepository.findByRiderId(rider, org.springframework.data.domain.PageRequest.of(0, 10, org.springframework.data.domain.Sort.by(org.springframework.data.domain.Sort.Direction.DESC, "requestedAt"))).get(0);
        active.cancel("RIDER", "test");
        rideRepository.saveAndFlush(active);
        Ride next = rideRepository.saveAndFlush(Ride.builder()
                .riderId(rider).activeRiderKey(rider)
                .pickupLat(30.0).pickupLng(31.0).dropoffLat(30.1).dropoffLng(31.1)
                .status(RideStatus.REQUESTED).vehicleType("STANDARD").build());
        assertThat(next.getId()).isNotNull();
    }

    @Test
    void oneDriverCannotHoldTwoRidesEvenWhenClaimingThemAtTheSameTime() throws Exception {
        UUID driver = UUID.randomUUID();
        List<Ride> rides = new ArrayList<>();
        for (int i = 0; i < 8; i++) {
            rides.add(newRide());
        }
        ExecutorService pool = Executors.newFixedThreadPool(rides.size());
        CountDownLatch ready = new CountDownLatch(rides.size());
        CountDownLatch go = new CountDownLatch(1);
        TransactionTemplate tx = new TransactionTemplate(txManager);
        List<Future<Integer>> results = new ArrayList<>();
        for (Ride ride : rides) {
            results.add(pool.submit(() -> {
                ready.countDown();
                go.await();
                try {
                    return tx.execute(s -> rideRepository.claimForDriver(ride.getId(), driver, Instant.now()));
                } catch (org.springframework.dao.DataIntegrityViolationException e) {
                    return 0;
                }
            }));
        }
        ready.await();
        go.countDown();
        int won = 0;
        for (Future<Integer> f : results) {
            won += f.get(30, TimeUnit.SECONDS);
        }
        pool.shutdown();
        assertThat(pool.awaitTermination(10, TimeUnit.SECONDS)).isTrue();
        assertThat(won).isEqualTo(1);
    }
}
