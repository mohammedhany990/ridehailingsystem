package com.ridehailing.rideservice.controller;

import com.ridehailing.contract.AdminCode;
import com.ridehailing.contract.ApiResponse;
import com.ridehailing.rideservice.dto.*;
import com.ridehailing.rideservice.service.AdminComplaintService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

@RestController
@RequestMapping("/api/rides/admin/complaints")
@RequiredArgsConstructor
public class AdminComplaintController {

    private final AdminComplaintService complaints;

    @GetMapping
    public ResponseEntity<ApiResponse<AdminPage<ComplaintRow>>> list(
            @RequestParam(required = false) String status,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size
    ) {
        return ResponseEntity.ok(ApiResponse.success(AdminCode.COMPLAINTS_LISTED, "Complaints listed",
                complaints.list(status, page, size)));
    }

    @GetMapping("/{complaintId}")
    public ResponseEntity<ApiResponse<ComplaintDetail>> detail(@PathVariable UUID complaintId) {
        return ResponseEntity.ok(ApiResponse.success(AdminCode.COMPLAINT_VIEWED, "Complaint fetched",
                complaints.detail(complaintId)));
    }

    @PostMapping
    public ResponseEntity<ApiResponse<ComplaintDetail>> create(
            @AuthenticationPrincipal Jwt jwt,
            @Valid @RequestBody ComplaintCreateRequest request
    ) {
        return ResponseEntity.ok(ApiResponse.success(AdminCode.COMPLAINT_CREATED, "Complaint logged",
                complaints.create(request, jwt)));
    }

    @PostMapping("/{complaintId}/status")
    public ResponseEntity<ApiResponse<ComplaintDetail>> update(
            @PathVariable UUID complaintId,
            @AuthenticationPrincipal Jwt jwt,
            @Valid @RequestBody ComplaintUpdateRequest request
    ) {
        return ResponseEntity.ok(ApiResponse.success(AdminCode.COMPLAINT_UPDATED, "Complaint updated",
                complaints.update(complaintId, request, jwt)));
    }
}
