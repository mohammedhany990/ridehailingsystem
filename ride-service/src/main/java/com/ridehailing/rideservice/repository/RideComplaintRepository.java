package com.ridehailing.rideservice.repository;

import com.ridehailing.rideservice.entity.ComplaintStatus;
import com.ridehailing.rideservice.entity.RideComplaint;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface RideComplaintRepository extends JpaRepository<RideComplaint, UUID> {

    Page<RideComplaint> findByStatus(ComplaintStatus status, Pageable pageable);

    List<RideComplaint> findByRideIdOrderByCreatedAtDesc(UUID rideId);
}
