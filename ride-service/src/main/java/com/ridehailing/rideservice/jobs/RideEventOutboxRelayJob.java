package com.ridehailing.rideservice.jobs;

import com.ridehailing.rideservice.entity.OutboxStatus;
import com.ridehailing.rideservice.entity.RideEventOutbox;
import com.ridehailing.rideservice.kafka.RideEventPublisher;
import com.ridehailing.rideservice.repository.RideEventOutboxRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import net.javacrumbs.shedlock.spring.annotation.SchedulerLock;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.PageRequest;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.List;

@Component
@RequiredArgsConstructor
@Slf4j
public class RideEventOutboxRelayJob {

    private final RideEventOutboxRepository outboxRepository;
    private final RideEventPublisher rideEventPublisher;

    @Value("${app.jobs.outbox-batch-size:20}")
    private int batchSize;

    @Value("${app.jobs.outbox-max-attempts:10}")
    private int maxAttempts;

    @Scheduled(fixedDelayString = "${app.jobs.outbox-relay-ms:2000}", initialDelay = 5000)
    @SchedulerLock(name = "rideEventOutboxRelay", lockAtLeastFor = "PT1S", lockAtMostFor = "PT1M")
    public void relayPendingEvents() {
        List<RideEventOutbox> pending = outboxRepository.findByStatusOrderByCreatedAtAsc(
                OutboxStatus.PENDING, PageRequest.of(0, batchSize));

        for (RideEventOutbox row : pending) {
            try {
                rideEventPublisher.publishNow(row.toEvent());
                row.markSent(Instant.now());
            } catch (RuntimeException e) {
                row.markAttemptFailed(e.toString());
                if (row.getAttempts() >= maxAttempts) {
                    row.markDead(e.toString());
                    log.error("Giving up on {} for ride {} after {} attempts, parked as DEAD for an operator: {}",
                            row.getEventType(), row.getRideId(), row.getAttempts(), e.toString());
                } else {
                    log.warn("Could not publish {} for ride {} yet (attempt {}/{}): {}",
                            row.getEventType(), row.getRideId(), row.getAttempts(), maxAttempts, e.toString());
                }
            }
            outboxRepository.save(row);
        }
    }
}
