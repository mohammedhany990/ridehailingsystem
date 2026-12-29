package com.ridehailing.rideservice.service;

import com.ridehailing.rideservice.entity.AdminAuditEntry;
import com.ridehailing.rideservice.repository.AdminAuditRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class AdminAuditService {

    private final AdminAuditRepository repository;

    @Transactional
    public AdminAuditEntry record(Jwt jwt, String action, String targetType, String targetId, String reason, String details) {
        AdminAuditEntry entry = AdminAuditEntry.builder()
                .actorId(UUID.fromString(jwt.getClaimAsString("userId")))
                .actorEmail(jwt.getSubject() == null ? "" : jwt.getSubject())
                .actorRole(jwt.getClaimAsString("role") == null ? "ADMIN" : jwt.getClaimAsString("role"))
                .action(action)
                .targetType(targetType)
                .targetId(targetId)
                .reason(reason == null ? "" : reason.trim())
                .details(details)
                .createdAt(Instant.now())
                .build();
        return repository.save(entry);
    }
}
