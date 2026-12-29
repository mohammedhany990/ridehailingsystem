package com.ridehailing.authservice.repository;

import com.ridehailing.authservice.entity.AdminAuditEntry;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;

import java.util.List;
import java.util.UUID;

public interface AdminAuditRepository extends JpaRepository<AdminAuditEntry, UUID>, JpaSpecificationExecutor<AdminAuditEntry> {

    List<AdminAuditEntry> findByTargetTypeAndTargetIdOrderByCreatedAtDesc(String targetType, String targetId);
}
