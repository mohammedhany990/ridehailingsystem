package com.ridehailing.rideservice.repository;

import com.ridehailing.rideservice.entity.DispatchOffer;
import com.ridehailing.rideservice.entity.DispatchOfferStatus;
import com.ridehailing.rideservice.entity.Ride;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.UUID;

public interface DispatchOfferRepository extends JpaRepository<DispatchOffer, UUID> {

    List<DispatchOffer> findByRideIdAndStatus(UUID rideId, DispatchOfferStatus status);

    boolean existsByRideIdAndDriverId(UUID rideId, UUID driverId);

    boolean existsByRideIdAndStatus(UUID rideId, DispatchOfferStatus status);

    boolean existsByRideIdAndDriverIdAndStatus(UUID rideId, UUID driverId, DispatchOfferStatus status);

    @Query("SELECT d.ride FROM DispatchOffer d "
            + "WHERE d.driverId = :driverId "
            + "AND d.status = com.ridehailing.rideservice.entity.DispatchOfferStatus.PENDING "
            + "AND d.ride.status = com.ridehailing.rideservice.entity.RideStatus.REQUESTED "
            + "ORDER BY d.offeredAt DESC")
    List<Ride> findPendingRidesForDriver(@Param("driverId") UUID driverId);
}
