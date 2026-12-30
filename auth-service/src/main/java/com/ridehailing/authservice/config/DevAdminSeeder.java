package com.ridehailing.authservice.config;

import com.ridehailing.authservice.entity.Role;
import com.ridehailing.authservice.entity.User;
import com.ridehailing.authservice.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;


@Slf4j
@Component
@Profile("dev")
@RequiredArgsConstructor
public class DevAdminSeeder implements ApplicationRunner {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;

    @Value("${app.dev-admin.email:admin@ryde.local}")
    private String email;

    @Value("${app.dev-admin.password:}")
    private String configuredPassword;

    @Override
    public void run(ApplicationArguments args) {
        if (userRepository.countByRole(Role.ADMIN) > 0) {
            return;
        }
        // No configured password, no operator: a generated password ends up in the log, and a log line
        // is not a secret store - it is a terminal, a CI artifact and whatever the reader pastes when
        // they ask for help. Anyone who wants a local operator sets ADMIN_SEED_PASSWORD.
        if (configuredPassword == null || configuredPassword.isBlank()) {
            log.warn("No ADMIN_SEED_PASSWORD configured, so no local operator was created.");
            return;
        }

        userRepository.save(User.builder()
                .name("Dev Admin")
                .email(email)
                .phone("+201000000000")
                .password(passwordEncoder.encode(configuredPassword))
                .role(Role.ADMIN)
                .enabled(true)
                .mustChangePassword(true)
                .build());

        log.info("DEV PROFILE ONLY: created the local operator {} from ADMIN_SEED_PASSWORD. "
                + "It must be changed on first sign-in and never exists outside the dev profile.", email);
    }

}
