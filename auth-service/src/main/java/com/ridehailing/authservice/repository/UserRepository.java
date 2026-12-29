package com.ridehailing.authservice.repository;

import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.UUID;

import com.ridehailing.authservice.entity.Role;
import com.ridehailing.authservice.entity.User;

public interface UserRepository extends JpaRepository<User, UUID>, org.springframework.data.jpa.repository.JpaSpecificationExecutor<User> {
    Optional<User> findByEmail(String email);

    long countByRole(Role role);

    long countByEnabledTrue();

    boolean existsByEmail(String email);

    Optional<User> findByOauthProviderAndOauthId(String oauthProvider, String oauthId);
}
