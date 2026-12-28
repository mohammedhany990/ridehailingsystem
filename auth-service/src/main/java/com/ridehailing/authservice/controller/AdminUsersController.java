package com.ridehailing.authservice.controller;

import com.ridehailing.authservice.dto.AdminUserPage;
import com.ridehailing.authservice.dto.AdminUserRow;
import com.ridehailing.authservice.entity.Role;
import com.ridehailing.authservice.entity.User;
import com.ridehailing.authservice.dto.AdminActionRequest;
import com.ridehailing.authservice.exception.InvalidRoleException;
import com.ridehailing.authservice.exception.UserNotFoundException;
import com.ridehailing.authservice.repository.UserRepository;
import com.ridehailing.authservice.service.AdminAuditService;
import com.ridehailing.contract.AdminCode;
import com.ridehailing.contract.ApiResponse;
import jakarta.persistence.criteria.Predicate;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/auth/admin/users")
@RequiredArgsConstructor
public class AdminUsersController {

    private static final int MAX_PAGE_SIZE = 100;

    private final UserRepository userRepository;
    private final AdminAuditService auditService;

    @GetMapping
    public ResponseEntity<ApiResponse<AdminUserPage>> users(
            @RequestParam(required = false) String q,
            @RequestParam(required = false) String role,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size
    ) {
        Role roleFilter = parseRole(role);
        String search = q == null ? null : q.trim().toLowerCase();
        Specification<User> spec = (root, query, cb) -> {
            List<Predicate> predicates = new ArrayList<>();
            if (roleFilter != null) {
                predicates.add(cb.equal(root.get("role"), roleFilter));
            }
            if (search != null && !search.isEmpty()) {
                String like = "%" + search + "%";
                predicates.add(cb.or(
                        cb.like(cb.lower(root.get("name")), like),
                        cb.like(cb.lower(root.get("email")), like),
                        cb.like(cb.lower(root.get("phone")), like)
                ));
            }
            return cb.and(predicates.toArray(new Predicate[0]));
        };
        Pageable pageable = PageRequest.of(Math.max(page, 0), clamp(size), Sort.by(Sort.Direction.DESC, "createdAt"));
        Page<User> result = userRepository.findAll(spec, pageable);
        return ResponseEntity.ok(ApiResponse.success(AdminCode.USERS_LISTED, "Users listed",
                new AdminUserPage(result.getContent().stream().map(this::toRow).toList(),
                        result.getTotalElements(), result.getNumber(), result.getSize())));
    }

    @GetMapping("/lookup")
    public ResponseEntity<ApiResponse<List<AdminUserRow>>> lookup(@RequestParam String ids) {
        List<UUID> wanted = new ArrayList<>();
        for (String part : ids.split(",")) {
            String value = part.trim();
            if (value.isEmpty()) {
                continue;
            }
            try {
                wanted.add(UUID.fromString(value));
            } catch (IllegalArgumentException invalid) {
                return ResponseEntity.ok(ApiResponse.success(AdminCode.USERS_LISTED, "Users listed", List.of()));
            }
        }
        List<AdminUserRow> rows = wanted.isEmpty()
                ? List.of()
                : userRepository.findAllById(wanted).stream().map(this::toRow).toList();
        return ResponseEntity.ok(ApiResponse.success(AdminCode.USERS_LISTED, "Users listed", rows));
    }

    @GetMapping("/{userId}")
    public ResponseEntity<ApiResponse<AdminUserRow>> user(@PathVariable UUID userId) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new UserNotFoundException("User not found"));
        return ResponseEntity.ok(ApiResponse.success(AdminCode.USER_VIEWED, "User fetched", toRow(user)));
    }

    @PostMapping("/{userId}/suspend")
    public ResponseEntity<ApiResponse<AdminUserRow>> suspend(
            @PathVariable UUID userId,
            @AuthenticationPrincipal User admin,
            @Valid @RequestBody AdminActionRequest request
    ) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new UserNotFoundException("User not found"));
        if (user.getRole() == Role.ADMIN) {
            throw new InvalidRoleException("An operator account cannot be suspended from here");
        }
        user.setSuspended(true);
        user.setSuspensionReason(request.reason().trim());
        user.setSuspendedAt(Instant.now());
        user.setSuspendedBy(admin.getId());
        User saved = userRepository.save(user);
        auditService.record(admin.getId(), admin.getEmail(), admin.getRole().name(),
                "ACCOUNT_SUSPENDED", targetType(saved), saved.getId().toString(), request.reason(),
                "role=" + saved.getRole());
        return ResponseEntity.ok(ApiResponse.success(AdminCode.ACCOUNT_SUSPENDED, "Account suspended", toRow(saved)));
    }

    @PostMapping("/{userId}/reinstate")
    public ResponseEntity<ApiResponse<AdminUserRow>> reinstate(
            @PathVariable UUID userId,
            @AuthenticationPrincipal User admin,
            @Valid @RequestBody AdminActionRequest request
    ) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new UserNotFoundException("User not found"));
        String previous = user.getSuspensionReason();
        user.setSuspended(false);
        user.setSuspensionReason(null);
        user.setSuspendedAt(null);
        user.setSuspendedBy(null);
        User saved = userRepository.save(user);
        auditService.record(admin.getId(), admin.getEmail(), admin.getRole().name(),
                "ACCOUNT_REINSTATED", targetType(saved), saved.getId().toString(), request.reason(),
                previous == null ? null : "previous reason=" + previous);
        return ResponseEntity.ok(ApiResponse.success(AdminCode.ACCOUNT_REINSTATED, "Account reinstated", toRow(saved)));
    }

    private AdminUserRow toRow(User user) {
        return new AdminUserRow(user.getId(), user.getName(), user.getEmail(), user.getPhone(),
                user.getRole(), user.isEnabled(), user.getRating(), user.isSuspended(),
                user.getSuspensionReason(), user.getCreatedAt());
    }

    private static String targetType(User user) {
        return switch (user.getRole()) {
            case DRIVER -> "DRIVER";
            case RIDER -> "RIDER";
            default -> "ACCOUNT";
        };
    }

    private static Role parseRole(String role) {
        if (role == null || role.isBlank()) {
            return null;
        }
        try {
            return Role.valueOf(role.trim().toUpperCase());
        } catch (IllegalArgumentException invalid) {
            throw new InvalidRoleException("Unknown role: " + role);
        }
    }

    private static int clamp(int size) {
        if (size <= 0) {
            return 20;
        }
        return Math.min(size, MAX_PAGE_SIZE);
    }
}
