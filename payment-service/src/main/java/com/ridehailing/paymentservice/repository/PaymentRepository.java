package com.ridehailing.paymentservice.repository;

import com.ridehailing.paymentservice.entity.Payment;
import java.util.List;
import java.time.Instant;
import com.ridehailing.paymentservice.entity.PaymentStatus;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

import java.util.Optional;
import java.util.UUID;

public interface PaymentRepository extends JpaRepository<Payment, UUID> {

    Optional<Payment> findByRideId(UUID rideId);

    Optional<Payment> findByStripePaymentIntentId(String stripePaymentIntentId);

    Page<Payment> findByRiderIdOrderByCreatedAtDesc(UUID riderId, Pageable pageable);

    List<Payment> findByRiderIdAndStatusInOrderByCreatedAtDesc(UUID riderId, java.util.Collection<PaymentStatus> statuses);

    Page<Payment> findByDriverIdOrderByCreatedAtDesc(UUID driverId, Pageable pageable);

    List<Payment> findByDriverIdAndStatusAndCreatedAtGreaterThanEqual(UUID driverId, PaymentStatus status, Instant from);

    List<Payment> findByStatusAndCreatedAtGreaterThanEqualAndCreatedAtLessThan(
            PaymentStatus status, Instant from, Instant to);

    @Query("select p from Payment p where p.driverId = :driverId "
            + "and p.status = com.ridehailing.paymentservice.entity.PaymentStatus.SUCCEEDED "
            + "and p.createdAt >= :from and p.createdAt < :to order by p.createdAt desc")
    List<Payment> findSucceededForDriverBetween(@Param("driverId") UUID driverId,
                                                @Param("from") Instant from,
                                                @Param("to") Instant to);

    long countByStatus(PaymentStatus status);

    @org.springframework.data.jpa.repository.Query("select coalesce(sum(p.amount), 0) from Payment p where p.status = com.ridehailing.paymentservice.entity.PaymentStatus.SUCCEEDED")
    java.math.BigDecimal sumSucceededAmounts();

    @org.springframework.data.jpa.repository.Query("select coalesce(sum(p.amount), 0) from Payment p where p.status = com.ridehailing.paymentservice.entity.PaymentStatus.SUCCEEDED and p.createdAt >= :from")
    java.math.BigDecimal sumSucceededAmountsSince(@org.springframework.data.repository.query.Param("from") Instant from);

    @Transactional
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("UPDATE Payment p SET p.status = :to, p.updatedAt = :now WHERE p.id = :id AND p.status IN :from")
    int transition(@Param("id") UUID id,
                   @Param("from") java.util.Collection<PaymentStatus> from,
                   @Param("to") PaymentStatus to,
                   @Param("now") Instant now);
}
