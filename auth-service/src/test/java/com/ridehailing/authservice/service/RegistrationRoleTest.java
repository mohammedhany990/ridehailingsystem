package com.ridehailing.authservice.service;

import com.ridehailing.authservice.dto.RegisterRequest;
import com.ridehailing.authservice.entity.Role;
import com.ridehailing.authservice.entity.User;
import com.ridehailing.authservice.exception.InvalidRoleException;
import com.ridehailing.authservice.oauth.GoogleTokenVerifier;
import com.ridehailing.authservice.otp.OtpService;
import com.ridehailing.authservice.repository.UserRepository;
import com.ridehailing.authservice.security.jwt.JwtTokenService;
import com.ridehailing.authservice.security.jwt.TokenRevocationService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.crypto.password.PasswordEncoder;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class RegistrationRoleTest {

    private UserRepository users;
    private PasswordEncoder encoder;
    private OtpService otp;
    private AuthService service;

    @BeforeEach
    void setUp() {
        users = mock(UserRepository.class);
        encoder = mock(PasswordEncoder.class);
        otp = mock(OtpService.class);
        service = new AuthService(users, encoder, mock(JwtTokenService.class), mock(AuthenticationManager.class),
                otp, mock(GoogleTokenVerifier.class), mock(TokenRevocationService.class));
        when(encoder.encode(any())).thenReturn("hashed");
        when(users.save(any(User.class))).thenAnswer(invocation -> invocation.getArgument(0));
    }

    @Test
    void signingUpWithTheAdminRoleIsRefusedAndCreatesNoAccount() {
        RegisterRequest request = RegisterRequest.builder()
                .name("Mallory")
                .email("mallory@example.test")
                .phone("+201000000999")
                .password("Password123!")
                .role(Role.ADMIN)
                .build();

        assertThatThrownBy(() -> service.register(request))
                .isInstanceOf(InvalidRoleException.class)
                .hasMessageContaining("rider or a driver");

        verify(users, never()).save(any(User.class));
        verifyNoInteractions(otp);
    }

    @Test
    void signingUpAsADriverStillCreatesADriver() {
        RegisterRequest request = RegisterRequest.builder()
                .name("Dina")
                .email("dina@example.test")
                .phone("+201000000998")
                .password("Password123!")
                .role(Role.DRIVER)
                .build();

        service.register(request);

        ArgumentCaptor<User> saved = ArgumentCaptor.forClass(User.class);
        verify(users).save(saved.capture());
        assertThat(saved.getValue().getRole()).isEqualTo(Role.DRIVER);
        assertThat(saved.getValue().isEnabled()).isFalse();
    }
}
