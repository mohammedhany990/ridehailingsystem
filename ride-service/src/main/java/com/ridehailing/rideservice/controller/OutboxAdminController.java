package com.ridehailing.rideservice.controller;

import com.ridehailing.contract.ApiResponse;
import com.ridehailing.contract.RideCode;
import com.ridehailing.rideservice.dto.OutboxStatusResponse;
import com.ridehailing.rideservice.entity.OutboxStatus;
import com.ridehailing.rideservice.repository.RideEventOutboxRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/rides/admin/outbox")
@RequiredArgsConstructor
public class OutboxAdminController {

    private final RideEventOutboxRepository outboxRepository;

    @GetMapping
    public ResponseEntity<ApiResponse<OutboxStatusResponse>> status() {
        List<OutboxStatusResponse.DeadEvent> dead = outboxRepository
                .findAllByStatusOrderByCreatedAtAsc(OutboxStatus.DEAD)
                .stream()
                .map(row -> new OutboxStatusResponse.DeadEvent(
                        row.getId(),
                        row.getEventType(),
                        row.getRideId(),
                        row.getFareAmount(),
                        row.getCurrency(),
                        row.getAttempts(),
                        row.getLastError(),
                        row.getCreatedAt()))
                .toList();

        OutboxStatusResponse response = new OutboxStatusResponse(
                outboxRepository.countByStatus(OutboxStatus.PENDING),
                outboxRepository.countByStatus(OutboxStatus.DEAD),
                dead);

        return ResponseEntity.ok(ApiResponse.success(RideCode.ADMIN_STATS_FETCHED, "Outbox status", response));
    }
}
