package com.ridehailing.userservice.controller;

import com.ridehailing.userservice.exception.DriverRoleRequiredException;
import com.ridehailing.userservice.service.DriverProfileService;
import com.ridehailing.userservice.utils.JwtUtils;
import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.jwt.Jwt;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class DriverProfileRoleTest {

    private final DriverProfileService service = mock(DriverProfileService.class);
    private final JwtUtils jwtUtils = mock(JwtUtils.class);
    private final DriverProfileController controller = new DriverProfileController(service, jwtUtils);

    private Jwt token(String role) {
        Jwt jwt = mock(Jwt.class);
        when(jwt.getClaimAsString("userId")).thenReturn(UUID.randomUUID().toString());
        when(jwt.getClaimAsString("role")).thenReturn(role);
        when(jwtUtils.getUserId(jwt)).thenReturn(UUID.randomUUID());
        return jwt;
    }

    @Test
    void aRiderCannotRegisterADriverProfile() {
        assertThatThrownBy(() -> controller.registerDriverProfile(token("RIDER"), null))
                .isInstanceOf(DriverRoleRequiredException.class);
        verify(service, never()).registerDriverProfile(org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any());
    }

    @Test
    void anAdminCannotRegisterADriverProfile() {
        assertThatThrownBy(() -> controller.registerDriverProfile(token("ADMIN"), null))
                .isInstanceOf(DriverRoleRequiredException.class);
        verify(service, never()).registerDriverProfile(org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any());
    }
}
