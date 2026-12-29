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

import java.security.SecureRandom;

@Slf4j
@Component
@Profile("dev")
@RequiredArgsConstructor
public class DevAdminSeeder implements ApplicationRunner {

    private static final String ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*";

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
        boolean generated = configuredPassword == null || configuredPassword.isBlank();
        String password = generated ? generatePassword() : configuredPassword;

        userRepository.save(User.builder()
                .name("Dev Admin")
                .email(email)
                .phone("+201000000000")
                .password(passwordEncoder.encode(password))
                .role(Role.ADMIN)
                .enabled(true)
                .mustChangePassword(true)
                .build());

        if (generated) {
            log.warn("DEV PROFILE ONLY: created the local admin {} with the one-time password {}. "
                    + "It must be changed on first sign-in and never exists outside the dev profile.", email, password);
        } else {
            log.warn("DEV PROFILE ONLY: created the local admin {} from ADMIN_SEED_PASSWORD. "
                    + "It must be changed on first sign-in and never exists outside the dev profile.", email);
        }
    }

    private String generatePassword() {
        SecureRandom random = new SecureRandom();
        StringBuilder out = new StringBuilder();
        for (int i = 0; i < 18; i++) {
            out.append(ALPHABET.charAt(random.nextInt(ALPHABET.length())));
        }
        return out.toString();
    }
}
