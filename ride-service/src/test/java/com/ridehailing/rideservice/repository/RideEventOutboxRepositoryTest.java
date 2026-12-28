package com.ridehailing.rideservice.repository;

import com.ridehailing.rideservice.entity.OutboxStatus;
import com.ridehailing.rideservice.entity.RideEventOutbox;
import com.ridehailing.rideservice.event.RideEvent;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.jdbc.AutoConfigureTestDatabase;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.data.domain.PageRequest;
import org.springframework.test.context.TestPropertySource;

import java.math.BigDecimal;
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
        "spring.datasource.url=jdbc:h2:mem:outbox;DB_CLOSE_DELAY=-1;MODE=PostgreSQL"
})
class RideEventOutboxRepositoryTest {

    @Autowired
    RideEventOutboxRepository outboxRepository;

    @Test
    void storesAPendingPaymentEventAndReadsItBack() {
        RideEvent event = RideEvent.completed(
                UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), new BigDecimal("120.00"), "EGP");

        outboxRepository.save(RideEventOutbox.pending(event));

        List<RideEventOutbox> pending = outboxRepository.findByStatusOrderByCreatedAtAsc(
                OutboxStatus.PENDING, PageRequest.of(0, 20));
        assertThat(pending).hasSize(1);
        RideEventOutbox row = pending.getFirst();
        assertThat(row.getEventType()).isEqualTo("RIDE_COMPLETED");
        assertThat(row.getRideId()).isEqualTo(event.rideId());
        assertThat(row.getFareAmount()).isEqualByComparingTo("120.00");
        assertThat(row.getCurrency()).isEqualTo("EGP");
        assertThat(row.getOccurredAt()).isNotNull();
        assertThat(outboxRepository.countByStatus(OutboxStatus.PENDING)).isEqualTo(1);
    }

    @Test
    void sentEventsLeaveThePendingQueue() {
        RideEventOutbox row = outboxRepository.save(RideEventOutbox.pending(RideEvent.completed(
                UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), new BigDecimal("55.00"), "EGP")));

        row.markSent(java.time.Instant.now());
        outboxRepository.save(row);

        assertThat(outboxRepository.findByStatusOrderByCreatedAtAsc(OutboxStatus.PENDING, PageRequest.of(0, 20)))
                .isEmpty();
        assertThat(outboxRepository.countByStatus(OutboxStatus.SENT)).isEqualTo(1);
    }
}
