package com.ridehailing.paymentservice.repository;

import com.ridehailing.paymentservice.entity.DriverPayout;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface DriverPayoutRepository extends JpaRepository<DriverPayout, UUID> {

    Optional<DriverPayout> findByDriverIdAndPeriodStartAndPeriodEnd(UUID driverId, Instant periodStart, Instant periodEnd);

    List<DriverPayout> findByPeriodStartAndPeriodEnd(Instant periodStart, Instant periodEnd);
}
