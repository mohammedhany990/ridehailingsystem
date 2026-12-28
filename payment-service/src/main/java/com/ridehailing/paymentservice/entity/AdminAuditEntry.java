package com.ridehailing.paymentservice.entity;

import jakarta.persistence.*;
import lombok.*;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(
        name = "admin_audit",
        indexes = {
                @Index(name = "idx_payment_admin_audit_target", columnList = "targetType,targetId"),
                @Index(name = "idx_payment_admin_audit_created", columnList = "createdAt")
        }
)
@Getter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class AdminAuditEntry {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(nullable = false, updatable = false)
    private UUID actorId;

    @Column(nullable = false, updatable = false)
    private String actorEmail;

    @Column(nullable = false, updatable = false, length = 32)
    private String actorRole;

    @Column(nullable = false, updatable = false, length = 64)
    private String action;

    @Column(nullable = false, updatable = false, length = 32)
    private String targetType;

    @Column(nullable = false, updatable = false, length = 64)
    private String targetId;

    @Column(nullable = false, updatable = false, length = 500)
    private String reason;

    @Column(updatable = false, length = 1000)
    private String details;

    @Column(nullable = false, updatable = false)
    private Instant createdAt;

    @PreUpdate
    public void rejectUpdate() {
        throw new IllegalStateException("Admin audit entries are immutable");
    }
}
