package com.ridehailing.rideservice.repository;

import com.ridehailing.rideservice.entity.Ride;
import com.ridehailing.rideservice.entity.RideStatus;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import java.time.Instant;

public interface RideRepository extends JpaRepository<Ride, UUID>, org.springframework.data.jpa.repository.JpaSpecificationExecutor<Ride> {

    List<Ride> findByStatusAndRequestedAtBefore(RideStatus status, Instant cutoff);

    @org.springframework.data.jpa.repository.EntityGraph(attributePaths = {"fare", "cancellation"})
    List<Ride> findByRiderId(UUID riderId, org.springframework.data.domain.Pageable pageable);

    @org.springframework.data.jpa.repository.EntityGraph(attributePaths = {"fare", "cancellation"})
    List<Ride> findByDriverId(UUID driverId, org.springframework.data.domain.Pageable pageable);

    List<Ride> findByStatus(RideStatus status);
    long countByStatus(RideStatus status);
    long countByRiderIdAndStatus(UUID riderId, RideStatus status);
    long countByRequestedAtAfter(Instant from);

    @Query("SELECT r FROM Ride r LEFT JOIN FETCH r.fare LEFT JOIN FETCH r.cancellation WHERE r.id = :id")
    Optional<Ride> findByIdWithDetails(@Param("id") UUID id);

    boolean existsByDriverIdAndStatusIn(UUID driverId, List<RideStatus> statuses);

    Optional<Ride> findFirstByDriverIdAndStatusOrderByRequestedAtDesc(UUID driverId, RideStatus status);
    @Query("SELECT r FROM Ride r LEFT JOIN FETCH r.cancellation WHERE r.driverId = :driverId AND ("
            + "(r.status = com.ridehailing.rideservice.entity.RideStatus.COMPLETED "
            + "AND r.completedAt >= :from AND r.completedAt < :to) OR "
            + "(r.status = com.ridehailing.rideservice.entity.RideStatus.CANCELLED "
            + "AND r.requestedAt >= :from AND r.requestedAt < :to))")
    List<Ride> findDriverTripsForEarnings(@Param("driverId") UUID driverId,
                                          @Param("from") Instant from,
                                          @Param("to") Instant to);

    @Transactional
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("UPDATE Ride r SET r.status = com.ridehailing.rideservice.entity.RideStatus.ACCEPTED, "
            + "r.driverId = :driverId, r.activeDriverKey = :driverId, r.acceptedAt = :now, r.version = r.version + 1 "
            + "WHERE r.id = :rideId AND r.status = com.ridehailing.rideservice.entity.RideStatus.REQUESTED")
    int claimForDriver(@Param("rideId") UUID rideId, @Param("driverId") UUID driverId, @Param("now") Instant now);
}
