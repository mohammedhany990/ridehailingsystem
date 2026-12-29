package com.ridehailing.authservice.service;

import com.ridehailing.authservice.config.DevAdminSeeder;
import com.ridehailing.authservice.repository.UserRepository;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.security.crypto.password.PasswordEncoder;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;

class DevAdminSeederProfileTest {

    @Test
    void theDevAdminSeederDoesNotExistOutsideTheDevProfile() {
        try (AnnotationConfigApplicationContext context = new AnnotationConfigApplicationContext()) {
            context.registerBean(UserRepository.class, () -> mock(UserRepository.class));
            context.registerBean(PasswordEncoder.class, () -> mock(PasswordEncoder.class));
            context.register(DevAdminSeeder.class);
            context.refresh();

            assertThat(context.getBeanNamesForType(DevAdminSeeder.class)).isEmpty();
        }
    }

    @Test
    void theDevAdminSeederIsPresentInTheDevProfile() {
        try (AnnotationConfigApplicationContext context = new AnnotationConfigApplicationContext()) {
            context.getEnvironment().setActiveProfiles("dev");
            context.registerBean(UserRepository.class, () -> mock(UserRepository.class));
            context.registerBean(PasswordEncoder.class, () -> mock(PasswordEncoder.class));
            context.register(DevAdminSeeder.class);
            context.refresh();

            assertThat(context.getBeanNamesForType(DevAdminSeeder.class)).hasSize(1);
        }
    }
}
