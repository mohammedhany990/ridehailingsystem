package com.ridehailing.rideservice.service;

import com.ridehailing.rideservice.dto.*;
import com.ridehailing.rideservice.entity.AdminAuditEntry;
import com.ridehailing.rideservice.entity.ComplaintStatus;
import com.ridehailing.rideservice.entity.Ride;
import com.ridehailing.rideservice.entity.RideComplaint;
import com.ridehailing.rideservice.repository.AdminAuditRepository;
import com.ridehailing.rideservice.repository.RideComplaintRepository;
import com.ridehailing.rideservice.repository.RideRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class AdminComplaintService {

    private final RideComplaintRepository complaints;
    private final RideRepository rides;
    private final AdminAuditRepository audit;
    private final AdminAuditService auditService;

    @Transactional(readOnly = true)
    public AdminPage<ComplaintRow> list(String status, int page, int size) {
        PageRequest request = PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), 100),
                Sort.by(Sort.Direction.DESC, "createdAt"));
        Page<RideComplaint> found = status == null || status.isBlank()
                ? complaints.findAll(request)
                : complaints.findByStatus(ComplaintStatus.valueOf(status), request);
        List<ComplaintRow> rows = found.getContent().stream().map(AdminComplaintService::toRow).toList();
        return new AdminPage<>(rows, found.getTotalElements(), request.getPageNumber(), request.getPageSize());
    }

    @Transactional(readOnly = true)
    public ComplaintDetail detail(UUID complaintId) {
        RideComplaint complaint = complaints.findById(complaintId)
                .orElseThrow(() -> new IllegalStateException("Complaint not found"));
        List<AdminAuditRow> actions = audit
                .findByTargetTypeAndTargetIdOrderByCreatedAtDesc("COMPLAINT", complaintId.toString())
                .stream()
                .map(AdminComplaintService::toAuditRow)
                .toList();
        return new ComplaintDetail(toRow(complaint), actions);
    }

    @Transactional
    public ComplaintDetail create(ComplaintCreateRequest request, Jwt jwt) {
        Ride ride = rides.findById(request.rideId())
                .orElseThrow(() -> new IllegalStateException("Ride not found"));
        UUID actorId = UUID.fromString(jwt.getClaimAsString("userId"));
        String actorEmail = jwt.getSubject() == null ? "" : jwt.getSubject();
        Instant now = Instant.now();
        RideComplaint complaint = RideComplaint.builder()
                .id(UUID.randomUUID())
                .rideId(ride.getId())
                .riderId(ride.getRiderId())
                .driverId(ride.getDriverId())
                .category(request.category().trim())
                .body(request.body().trim())
                .status(ComplaintStatus.OPEN)
                .createdBy(actorId)
                .createdByEmail(actorEmail)
                .createdAt(now)
                .build();
        complaints.save(complaint);
        auditService.record(jwt, "COMPLAINT_CREATED", "COMPLAINT", complaint.getId().toString(),
                reason(request.reason(), "Complaint logged from the console"),
                "category=" + complaint.getCategory() + "; ride=" + complaint.getRideId());
        return detail(complaint.getId());
    }

    @Transactional
    public ComplaintDetail update(UUID complaintId, ComplaintUpdateRequest request, Jwt jwt) {
        RideComplaint complaint = complaints.findById(complaintId)
                .orElseThrow(() -> new IllegalStateException("Complaint not found"));
        ComplaintStatus next = ComplaintStatus.valueOf(request.status().trim().toUpperCase());
        if (complaint.getStatus() == ComplaintStatus.RESOLVED || complaint.getStatus() == ComplaintStatus.DISMISSED) {
            throw new IllegalStateException("This complaint is already " + complaint.getStatus());
        }
        String resolution = request.resolution() == null ? "" : request.resolution().trim();
        if ((next == ComplaintStatus.RESOLVED || next == ComplaintStatus.DISMISSED) && resolution.isEmpty()) {
            throw new IllegalStateException("Closing a complaint needs what was decided");
        }
        complaint.setStatus(next);
        if (next == ComplaintStatus.RESOLVED || next == ComplaintStatus.DISMISSED) {
            complaint.setResolution(resolution);
            complaint.setResolvedBy(UUID.fromString(jwt.getClaimAsString("userId")));
            complaint.setResolvedByEmail(jwt.getSubject() == null ? "" : jwt.getSubject());
            complaint.setResolvedAt(Instant.now());
        }
        complaints.save(complaint);
        auditService.record(jwt, "COMPLAINT_" + next.name(), "COMPLAINT", complaint.getId().toString(),
                reason(resolution, "Complaint moved to " + next.name()),
                "status=" + next.name());
        return detail(complaint.getId());
    }

    private static String reason(String value, String fallback) {
        return value == null || value.isBlank() ? fallback : value.trim();
    }

    private static ComplaintRow toRow(RideComplaint complaint) {
        return new ComplaintRow(
                complaint.getId(),
                complaint.getRideId(),
                complaint.getRiderId(),
                complaint.getDriverId(),
                complaint.getCategory(),
                complaint.getBody(),
                complaint.getStatus().name(),
                complaint.getResolution(),
                complaint.getResolvedByEmail(),
                complaint.getResolvedAt(),
                complaint.getCreatedByEmail(),
                complaint.getCreatedAt()
        );
    }

    private static AdminAuditRow toAuditRow(AdminAuditEntry entry) {
        return new AdminAuditRow(entry.getId(), entry.getActorId(), entry.getActorEmail(), entry.getActorRole(),
                entry.getAction(), entry.getTargetType(), entry.getTargetId(), entry.getReason(), entry.getDetails(),
                entry.getCreatedAt());
    }
}
