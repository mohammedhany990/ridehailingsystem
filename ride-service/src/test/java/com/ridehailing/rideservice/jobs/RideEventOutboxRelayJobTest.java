package com.ridehailing.rideservice.jobs;

import com.ridehailing.rideservice.entity.OutboxStatus;
import com.ridehailing.rideservice.entity.RideEventOutbox;
import com.ridehailing.rideservice.event.RideEvent;
import com.ridehailing.rideservice.kafka.RideEventPublisher;
import com.ridehailing.rideservice.repository.RideEventOutboxRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class RideEventOutboxRelayJobTest {

    @Mock
    private RideEventOutboxRepository outboxRepository;

    @Mock
    private RideEventPublisher rideEventPublisher;

    @InjectMocks
    private RideEventOutboxRelayJob job;

    private RideEventOutbox pendingRow() {
        UUID rideId = UUID.randomUUID();
        return RideEventOutbox.pending(RideEvent.completed(
                rideId, UUID.randomUUID(), UUID.randomUUID(), new BigDecimal("120.00"), "EGP"));
    }

    @Test
    void publishesAPendingEventAndMarksItSent() {
        ReflectionTestUtils.setField(job, "batchSize", 20);
        ReflectionTestUtils.setField(job, "maxAttempts", 10);
        RideEventOutbox row = pendingRow();
        when(outboxRepository.findByStatusOrderByCreatedAtAsc(eq(OutboxStatus.PENDING), any()))
                .thenReturn(List.of(row));

        job.relayPendingEvents();

        assertThat(row.getStatus()).isEqualTo(OutboxStatus.SENT);
        assertThat(row.getSentAt()).isNotNull();
        assertThat(row.getAttempts()).isZero();
        verify(rideEventPublisher).publishNow(any(RideEvent.class));
        verify(outboxRepository).save(row);
    }

    @Test
    void keepsTheEventPendingWhenTheBrokerRefusesIt() {
        ReflectionTestUtils.setField(job, "batchSize", 20);
        ReflectionTestUtils.setField(job, "maxAttempts", 10);
        RideEventOutbox row = pendingRow();
        when(outboxRepository.findByStatusOrderByCreatedAtAsc(eq(OutboxStatus.PENDING), any()))
                .thenReturn(List.of(row));
        doThrow(new IllegalStateException("Could not publish RIDE_COMPLETED"))
                .when(rideEventPublisher).publishNow(any(RideEvent.class));

        job.relayPendingEvents();

        assertThat(row.getStatus()).isEqualTo(OutboxStatus.PENDING);
        assertThat(row.getAttempts()).isEqualTo(1);
        assertThat(row.getLastError()).contains("RIDE_COMPLETED");
        verify(outboxRepository).save(row);
    }

    @Test
    void parksTheEventAsDeadOnceTheAttemptCeilingIsReached() {
        ReflectionTestUtils.setField(job, "batchSize", 20);
        ReflectionTestUtils.setField(job, "maxAttempts", 3);
        RideEventOutbox row = pendingRow();
        when(outboxRepository.findByStatusOrderByCreatedAtAsc(eq(OutboxStatus.PENDING), any()))
                .thenReturn(List.of(row));
        doThrow(new IllegalStateException("poison event"))
                .when(rideEventPublisher).publishNow(any(RideEvent.class));

        job.relayPendingEvents();
        job.relayPendingEvents();
        assertThat(row.getStatus()).isEqualTo(OutboxStatus.PENDING);
        assertThat(row.getAttempts()).isEqualTo(2);

        job.relayPendingEvents();
        assertThat(row.getStatus()).isEqualTo(OutboxStatus.DEAD);
        assertThat(row.getAttempts()).isEqualTo(3);
        assertThat(row.getLastError()).contains("poison event");
        verify(outboxRepository, times(3)).save(row);
    }

    @Test
    void aDeadEventIsNotRetriedAgain() {
        ReflectionTestUtils.setField(job, "batchSize", 20);
        ReflectionTestUtils.setField(job, "maxAttempts", 1);
        RideEventOutbox row = pendingRow();
        when(outboxRepository.findByStatusOrderByCreatedAtAsc(eq(OutboxStatus.PENDING), any()))
                .thenReturn(List.of(row))
                .thenReturn(List.of());
        doThrow(new IllegalStateException("poison event"))
                .when(rideEventPublisher).publishNow(any(RideEvent.class));

        job.relayPendingEvents();
        job.relayPendingEvents();

        assertThat(row.getStatus()).isEqualTo(OutboxStatus.DEAD);
        assertThat(row.getAttempts()).isEqualTo(1);
        verify(rideEventPublisher, times(1)).publishNow(any(RideEvent.class));
    }

    @Test
    void retriesUntilTheBrokerAcceptsIt() {
        ReflectionTestUtils.setField(job, "batchSize", 20);
        ReflectionTestUtils.setField(job, "maxAttempts", 10);
        RideEventOutbox row = pendingRow();
        when(outboxRepository.findByStatusOrderByCreatedAtAsc(eq(OutboxStatus.PENDING), any()))
                .thenReturn(List.of(row));
        doThrow(new IllegalStateException("broker down"))
                .doNothing()
                .when(rideEventPublisher).publishNow(any(RideEvent.class));

        job.relayPendingEvents();
        assertThat(row.getStatus()).isEqualTo(OutboxStatus.PENDING);

        job.relayPendingEvents();
        assertThat(row.getStatus()).isEqualTo(OutboxStatus.SENT);
        assertThat(row.getAttempts()).isEqualTo(1);
    }

    @Test
    void sendsTheEventPayloadThatCreatesThePayment() {
        ReflectionTestUtils.setField(job, "batchSize", 20);
        ReflectionTestUtils.setField(job, "maxAttempts", 10);
        RideEventOutbox row = pendingRow();
        when(outboxRepository.findByStatusOrderByCreatedAtAsc(eq(OutboxStatus.PENDING), any()))
                .thenReturn(List.of(row));

        job.relayPendingEvents();

        org.mockito.ArgumentCaptor<RideEvent> captor = org.mockito.ArgumentCaptor.forClass(RideEvent.class);
        verify(rideEventPublisher).publishNow(captor.capture());
        assertThat(captor.getValue().eventType()).isEqualTo("RIDE_COMPLETED");
        assertThat(captor.getValue().rideId()).isEqualTo(row.getRideId());
        assertThat(captor.getValue().fareAmount()).isEqualByComparingTo("120.00");
        assertThat(captor.getValue().currency()).isEqualTo("EGP");
    }
}
