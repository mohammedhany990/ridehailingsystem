package com.ridehailing.rideservice.service;

import com.ridehailing.rideservice.dto.*;
import com.ridehailing.rideservice.entity.*;
import com.ridehailing.rideservice.event.RideEvent;
import com.ridehailing.rideservice.exception.InvalidRideStateException;
import com.ridehailing.rideservice.exception.RideNotFoundException;
import com.ridehailing.rideservice.kafka.RideEventPublisher;
import com.ridehailing.rideservice.repository.AdminAuditRepository;
import com.ridehailing.rideservice.repository.RideRepository;
import jakarta.persistence.criteria.Predicate;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class AdminRideService {

    private static final int MAX_PAGE_SIZE = 100;

    private final RideRepository rideRepository;
    private final AdminAuditRepository auditRepository;
    private final AdminAuditService auditService;
    private final DispatchService dispatchService;
    private final RideRemoteService rideRemoteService;
    private final RideEventPublisher rideEventPublisher;

    @Value("${ride.minimum-fare:35.00}")
    private BigDecimal minimumFare;

    @Value("${ride.currency:EGP}")
    private String currency;

    @Transactional(readOnly = true)
    public AdminPage<AdminRideRow> list(String status, String from, String to, UUID driverId, UUID riderId,
                                        String search, int page, int size) {
        List<RideStatus> statuses = parseStatuses(status);
        Instant fromInstant = parseInstant(from, false);
        Instant toInstant = parseInstant(to, true);
        UUID rideId = parseUuid(search);
        boolean searchGiven = search != null && !search.isBlank();

        Specification<Ride> spec = (root, query, cb) -> {
            List<Predicate> predicates = new ArrayList<>();
            if (!statuses.isEmpty()) {
                predicates.add(root.get("status").in(statuses));
            }
            if (fromInstant != null) {
                predicates.add(cb.greaterThanOrEqualTo(root.get("requestedAt"), fromInstant));
            }
            if (toInstant != null) {
                predicates.add(cb.lessThan(root.get("requestedAt"), toInstant));
            }
            if (driverId != null) {
                predicates.add(cb.equal(root.get("driverId"), driverId));
            }
            if (riderId != null) {
                predicates.add(cb.equal(root.get("riderId"), riderId));
            }
            if (searchGiven) {
                predicates.add(rideId == null ? cb.disjunction() : cb.equal(root.get("id"), rideId));
            }
            return cb.and(predicates.toArray(new Predicate[0]));
        };

        Pageable pageable = PageRequest.of(Math.max(page, 0), clampSize(size),
                Sort.by(Sort.Direction.DESC, "requestedAt"));
        Page<Ride> result = rideRepository.findAll(spec, pageable);
        List<AdminRideRow> rows = result.getContent().stream().map(this::toRow).toList();
        return new AdminPage<>(rows, result.getTotalElements(), result.getNumber(), result.getSize());
    }

    @Transactional(readOnly = true)
    public AdminRideDetail detail(UUID rideId) {
        Ride ride = rideRepository.findByIdWithDetails(rideId)
                .orElseThrow(() -> new RideNotFoundException("Ride not found"));
        List<AdminAuditRow> actions = auditRepository
                .findByTargetTypeAndTargetIdOrderByCreatedAtDesc("RIDE", rideId.toString())
                .stream()
                .map(this::toAuditRow)
                .toList();
        return new AdminRideDetail(
                toRow(ride),
                ride.getProposedFare(),
                ride.getNegotiatedAmount(),
                ride.getRouteIndex(),
                ride.getPromoCode(),
                timeline(ride, actions),
                actions
        );
    }

    @Transactional
    public AdminActionOutcome forceComplete(UUID rideId, Jwt jwt, String reason) {
        Ride ride = rideRepository.findByIdWithDetails(rideId)
                .orElseThrow(() -> new RideNotFoundException("Ride not found"));
        if (ride.getStatus() != RideStatus.IN_PROGRESS) {
            throw new InvalidRideStateException(
                    "Only a ride in progress can be force-completed. This ride is " + ride.getStatus());
        }
        ride.complete();
        String source = ride.getFare() == null ? fareSource(ride) : "existing";
        if (ride.getFare() == null) {
            ride.setFare(quotedFare(ride));
        }
        Fare fare = ride.getFare();
        Ride saved = rideRepository.save(ride);
        try {
            rideRemoteService.finishDriverRide(saved.getDriverId());
        } catch (RuntimeException e) {
            log.warn("Driver {} could not be freed after force-completing ride {}: {}",
                    saved.getDriverId(), saved.getId(), e.toString());
        }
        rideEventPublisher.publish(RideEvent.completed(
                saved.getId(), saved.getRiderId(), saved.getDriverId(), fare.getTotalAmount(), fare.getCurrency()));
        AdminAuditEntry entry = auditService.record(jwt, "RIDE_FORCE_COMPLETE", "RIDE", saved.getId().toString(),
                reason.trim(), "fare=" + fare.getTotalAmount() + " " + fare.getCurrency() + "; source=" + source);
        return new AdminActionOutcome(toRow(saved), toAuditRow(entry), null);
    }

    @Transactional
    public AdminActionOutcome forceCancel(UUID rideId, Jwt jwt, String reason) {
        Ride ride = rideRepository.findByIdWithDetails(rideId)
                .orElseThrow(() -> new RideNotFoundException("Ride not found"));
        if (ride.getStatus() == RideStatus.COMPLETED || ride.getStatus() == RideStatus.CANCELLED) {
            throw new InvalidRideStateException("This ride is already " + ride.getStatus());
        }
        RideStatus previous = ride.getStatus();
        UUID driverId = ride.getDriverId();
        boolean driverOnRide = previous == RideStatus.IN_PROGRESS && driverId != null;

        ride.setStatus(RideStatus.CANCELLED);
        ride.setActiveRiderKey(null);
        ride.setActiveDriverKey(null);
        ride.setCancellation(RideCancellation.builder()
                .ride(ride)
                .cancelledBy("ADMIN")
                .reason(reason.trim())
                .cancelledAt(Instant.now())
                .build());
        Ride saved = rideRepository.save(ride);

        dispatchService.closeAll(saved, DispatchOfferStatus.EXPIRED, "Cancelled by an operator");
        if (driverOnRide) {
            try {
                rideRemoteService.releaseDriver(driverId);
            } catch (RuntimeException e) {
                log.warn("Driver {} could not be freed after force-cancelling ride {}: {}",
                        driverId, saved.getId(), e.toString());
            }
        }
        rideEventPublisher.publish(RideEvent.of(
                "RIDE_CANCELLED", saved.getId(), saved.getRiderId(), saved.getDriverId(), reason));
        AdminAuditEntry entry = auditService.record(jwt, "RIDE_FORCE_CANCEL", "RIDE", saved.getId().toString(),
                reason, "from=" + previous);
        return new AdminActionOutcome(toRow(saved), toAuditRow(entry), null);
    }

    @Transactional
    public AdminActionOutcome releaseDriver(UUID driverId, Jwt jwt, String reason) {
        UUID openRideId = rideRepository
                .findFirstByDriverIdAndStatusOrderByRequestedAtDesc(driverId, RideStatus.IN_PROGRESS)
                .map(Ride::getId)
                .orElse(null);
        rideRemoteService.releaseDriver(driverId);
        AdminAuditEntry entry = auditService.record(jwt, "DRIVER_RELEASED", "DRIVER", driverId.toString(),
                reason, openRideId == null ? "no ride in progress" : "ride in progress=" + openRideId);
        return new AdminActionOutcome(null, toAuditRow(entry), openRideId);
    }

    @Transactional(readOnly = true)
    public AdminPage<AdminAuditRow> audit(String action, String targetType, String targetId, int page, int size) {
        Specification<AdminAuditEntry> spec = (root, query, cb) -> {
            List<Predicate> predicates = new ArrayList<>();
            if (action != null && !action.isBlank()) {
                predicates.add(cb.equal(root.get("action"), action.trim()));
            }
            if (targetType != null && !targetType.isBlank()) {
                predicates.add(cb.equal(root.get("targetType"), targetType.trim()));
            }
            if (targetId != null && !targetId.isBlank()) {
                predicates.add(cb.equal(root.get("targetId"), targetId.trim()));
            }
            return cb.and(predicates.toArray(new Predicate[0]));
        };
        Pageable pageable = PageRequest.of(Math.max(page, 0), clampSize(size),
                Sort.by(Sort.Direction.DESC, "createdAt"));
        Page<AdminAuditEntry> result = auditRepository.findAll(spec, pageable);
        return new AdminPage<>(result.getContent().stream().map(this::toAuditRow).toList(),
                result.getTotalElements(), result.getNumber(), result.getSize());
    }

    private Fare quotedFare(Ride ride) {
        BigDecimal amount = ride.getNegotiatedAmount() != null ? ride.getNegotiatedAmount() : ride.getEstimatedFare();
        if (amount == null) {
            amount = minimumFare;
        }
        amount = amount.max(minimumFare);
        BigDecimal km = ride.getDistanceKm() == null ? BigDecimal.ZERO : BigDecimal.valueOf(ride.getDistanceKm());
        return Fare.builder()
                .ride(ride)
                .baseFare(amount)
                .distanceKm(km)
                .surgeMultiplier(BigDecimal.ONE)
                .totalAmount(amount)
                .currency(currency)
                .calculatedAt(Instant.now())
                .build();
    }

    private String fareSource(Ride ride) {
        if (ride.getFare() != null) {
            return "existing";
        }
        if (ride.getNegotiatedAmount() != null) {
            return "negotiated";
        }
        if (ride.getEstimatedFare() != null) {
            return "quoted estimate";
        }
        return "minimum fare";
    }

    private AdminRideRow toRow(Ride ride) {
        Fare fare = ride.getFare();
        RideCancellation cancellation = ride.getCancellation();
        return new AdminRideRow(
                ride.getId(),
                ride.getStatus(),
                ride.getVehicleType(),
                ride.getRiderId(),
                ride.getDriverId(),
                ride.getPickupLat(),
                ride.getPickupLng(),
                ride.getDropoffLat(),
                ride.getDropoffLng(),
                ride.getRequestedAt(),
                ride.getAcceptedAt(),
                ride.getStartedAt(),
                ride.getCompletedAt(),
                ride.getDistanceKm(),
                ride.getEstimatedFare(),
                fare == null ? null : fare.getTotalAmount(),
                fare == null ? null : fare.getCurrency(),
                cancellation == null ? null : cancellation.getReason(),
                cancellation == null ? null : cancellation.getCancelledBy(),
                cancellation == null ? null : cancellation.getCancellationFee()
        );
    }

    private AdminAuditRow toAuditRow(AdminAuditEntry entry) {
        return new AdminAuditRow(
                entry.getId(),
                entry.getActorId(),
                entry.getActorEmail(),
                entry.getActorRole(),
                entry.getAction(),
                entry.getTargetType(),
                entry.getTargetId(),
                entry.getReason(),
                entry.getDetails(),
                entry.getCreatedAt()
        );
    }

    private List<AdminTimelineStep> timeline(Ride ride, List<AdminAuditRow> actions) {
        List<AdminTimelineStep> steps = new ArrayList<>();
        if (ride.getRequestedAt() != null) {
            steps.add(new AdminTimelineStep("REQUESTED", ride.getRequestedAt(), "RIDER", null));
        }
        if (ride.getAcceptedAt() != null) {
            steps.add(new AdminTimelineStep("ACCEPTED", ride.getAcceptedAt(), "DRIVER", null));
        }
        if (ride.getStartedAt() != null) {
            steps.add(new AdminTimelineStep("IN_PROGRESS", ride.getStartedAt(), "DRIVER", null));
        }
        if (ride.getCompletedAt() != null) {
            steps.add(new AdminTimelineStep("COMPLETED", ride.getCompletedAt(), "DRIVER", null));
        }
        boolean cancelledByOperator = actions.stream().anyMatch(action -> action.action().equals("RIDE_FORCE_CANCEL"));
        if (ride.getCancellation() != null && !cancelledByOperator) {
            steps.add(new AdminTimelineStep("CANCELLED", ride.getCancellation().getCancelledAt(),
                    ride.getCancellation().getCancelledBy(), ride.getCancellation().getReason()));
        }
        for (AdminAuditRow action : actions) {
            steps.add(new AdminTimelineStep(action.action(), action.createdAt(), "ADMIN", action.reason()));
        }
        steps.sort(Comparator.comparing(AdminTimelineStep::at, Comparator.nullsLast(Comparator.naturalOrder())));
        return steps;
    }

    private static List<RideStatus> parseStatuses(String raw) {
        if (raw == null || raw.isBlank()) {
            return List.of();
        }
        List<RideStatus> out = new ArrayList<>();
        for (String part : raw.split(",")) {
            String value = part.trim().toUpperCase();
            if (value.isEmpty()) {
                continue;
            }
            try {
                out.add(RideStatus.valueOf(value));
            } catch (IllegalArgumentException e) {
                throw new InvalidRideStateException("Unknown ride status: " + part.trim());
            }
        }
        return out;
    }

    private static Instant parseInstant(String raw, boolean endOfDay) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        String value = raw.trim();
        if (value.length() == 10) {
            LocalDate date = LocalDate.parse(value);
            return (endOfDay ? date.plusDays(1) : date).atStartOfDay().toInstant(ZoneOffset.UTC);
        }
        return Instant.parse(value);
    }

    private static UUID parseUuid(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        try {
            return UUID.fromString(raw.trim());
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    private static int clampSize(int size) {
        if (size <= 0) {
            return 20;
        }
        return Math.min(size, MAX_PAGE_SIZE);
    }
}
