package com.ridehailing.authservice.service;

import com.ridehailing.authservice.dto.AdminAuditPage;
import com.ridehailing.authservice.dto.AdminAuditRow;
import com.ridehailing.authservice.entity.AdminAuditEntry;
import com.ridehailing.authservice.repository.AdminAuditRepository;
import jakarta.persistence.criteria.Predicate;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class AdminAuditService {

    private final AdminAuditRepository repository;

    @Transactional
    public AdminAuditEntry record(UUID actorId, String actorEmail, String actorRole,
                                  String action, String targetType, String targetId, String reason, String details) {
        AdminAuditEntry entry = AdminAuditEntry.builder()
                .actorId(actorId)
                .actorEmail(actorEmail == null ? "" : actorEmail)
                .actorRole(actorRole == null ? "ADMIN" : actorRole)
                .action(action)
                .targetType(targetType)
                .targetId(targetId)
                .reason(reason == null ? "" : reason.trim())
                .details(details)
                .createdAt(Instant.now())
                .build();
        return repository.save(entry);
    }

    @Transactional(readOnly = true)
    public List<AdminAuditRow> forTarget(String targetType, String targetId) {
        return repository.findByTargetTypeAndTargetIdOrderByCreatedAtDesc(targetType, targetId)
                .stream()
                .map(AdminAuditService::toRow)
                .toList();
    }

    @Transactional(readOnly = true)
    public AdminAuditPage page(String action, String targetType, String targetId, int page, int size) {
        Specification<AdminAuditEntry> spec = (root, query, cb) -> {
            List<Predicate> predicates = new ArrayList<>();
            if (action != null && !action.isBlank()) {
                predicates.add(cb.equal(root.get("action"), action.trim()));
            }
            if (targetType != null && !targetType.isBlank()) {
                predicates.add(cb.equal(root.get("targetType"), targetType.trim()));
            }
            if (targetId != null && !targetId.isBlank()) {
                predicates.add(cb.equal(root.get("targetId"), targetId.trim()));
            }
            return cb.and(predicates.toArray(new Predicate[0]));
        };
        Pageable pageable = PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), 100),
                Sort.by(Sort.Direction.DESC, "createdAt"));
        Page<AdminAuditEntry> result = repository.findAll(spec, pageable);
        return new AdminAuditPage(result.getContent().stream().map(AdminAuditService::toRow).toList(),
                result.getTotalElements(), result.getNumber(), result.getSize());
    }

    public static AdminAuditRow toRow(AdminAuditEntry entry) {
        return new AdminAuditRow(entry.getId(), entry.getActorId(), entry.getActorEmail(), entry.getActorRole(),
                entry.getAction(), entry.getTargetType(), entry.getTargetId(), entry.getReason(),
                entry.getDetails(), entry.getCreatedAt());
    }
}
