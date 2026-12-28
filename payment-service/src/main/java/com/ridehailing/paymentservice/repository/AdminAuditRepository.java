package com.ridehailing.paymentservice.repository;

import com.ridehailing.paymentservice.entity.AdminAuditEntry;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;

import java.util.UUID;

public interface AdminAuditRepository extends JpaRepository<AdminAuditEntry, UUID>, JpaSpecificationExecutor<AdminAuditEntry> {
}
