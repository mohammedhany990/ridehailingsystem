package com.ridehailing.userservice.repository;

import com.ridehailing.userservice.entity.DriverOnlineSession;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface DriverOnlineSessionRepository extends JpaRepository<DriverOnlineSession, UUID> {

    Optional<DriverOnlineSession> findFirstByDriverIdAndEndedAtIsNullOrderByStartedAtDesc(UUID driverId);

    @Query("SELECT s FROM DriverOnlineSession s WHERE s.driverId = :driverId "
            + "AND s.startedAt < :to AND (s.endedAt IS NULL OR s.endedAt > :from)")
    List<DriverOnlineSession> findOverlapping(@Param("driverId") UUID driverId,
                                              @Param("from") Instant from,
                                              @Param("to") Instant to);
}
