package com.ridehailing.rideservice.repository;

import com.ridehailing.rideservice.entity.OutboxStatus;
import com.ridehailing.rideservice.entity.RideEventOutbox;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface RideEventOutboxRepository extends JpaRepository<RideEventOutbox, UUID> {

    List<RideEventOutbox> findByStatusOrderByCreatedAtAsc(OutboxStatus status, Pageable page);

    long countByStatus(OutboxStatus status);

    List<RideEventOutbox> findAllByStatusOrderByCreatedAtAsc(OutboxStatus status);
}
