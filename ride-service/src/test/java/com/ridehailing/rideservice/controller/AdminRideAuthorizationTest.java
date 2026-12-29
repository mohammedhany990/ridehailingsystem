package com.ridehailing.rideservice.controller;

import com.ridehailing.rideservice.config.SecurityConfig;
import com.ridehailing.rideservice.dto.AdminPage;
import com.ridehailing.rideservice.service.AdminRideService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.util.List;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = AdminRideController.class)
@Import(SecurityConfig.class)
@TestPropertySource(properties = {
        "feign.client.config.location-service.url=http://localhost:1",
        "feign.client.config.map-service.url=http://localhost:1",
        "feign.client.config.pricing-service.url=http://localhost:1",
        "feign.client.config.user-service.url=http://localhost:1",
        "eureka.client.enabled=false",
        "spring.cloud.config.enabled=false",
        "jwt.secret=test-secret-test-secret-test-secret-test-secret",
        "app.internal-token=test-internal-token"
})
class AdminRideAuthorizationTest {

    @Autowired
    private MockMvc mvc;

    @MockitoBean
    private AdminRideService adminRideService;

    @MockitoBean
    private JwtDecoder jwtDecoder;

    @Test
    void anonymousCallerIsRejected() throws Exception {
        mvc.perform(get("/api/rides/admin/rides"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void riderTokenCannotReadTheRideList() throws Exception {
        mvc.perform(get("/api/rides/admin/rides")
                        .with(jwt().authorities(new SimpleGrantedAuthority("ROLE_RIDER"))))
                .andExpect(status().isForbidden());
    }

    @Test
    void driverTokenCannotForceCompleteARide() throws Exception {
        mvc.perform(post("/api/rides/admin/rides/" + UUID.randomUUID() + "/force-complete")
                        .with(jwt().authorities(new SimpleGrantedAuthority("ROLE_DRIVER")))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"reason\":\"stuck\"}"))
                .andExpect(status().isForbidden());
    }

    @Test
    void driverTokenCannotReleaseAnotherDriver() throws Exception {
        mvc.perform(post("/api/rides/admin/drivers/" + UUID.randomUUID() + "/release")
                        .with(jwt().authorities(new SimpleGrantedAuthority("ROLE_DRIVER")))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"reason\":\"stuck\"}"))
                .andExpect(status().isForbidden());
    }

    @Test
    void adminTokenCanReadTheRideList() throws Exception {
        when(adminRideService.list(any(), any(), any(), any(), any(), any(), anyInt(), anyInt()))
                .thenReturn(new AdminPage<>(List.of(), 0, 0, 20));

        mvc.perform(get("/api/rides/admin/rides")
                        .with(jwt().authorities(new SimpleGrantedAuthority("ROLE_ADMIN"))))
                .andExpect(status().isOk());
    }

    @Test
    void anActionWithoutAReasonIsRejected() throws Exception {
        mvc.perform(post("/api/rides/admin/rides/" + UUID.randomUUID() + "/force-cancel")
                        .with(jwt().authorities(new SimpleGrantedAuthority("ROLE_ADMIN")))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"reason\":\"  \"}"))
                .andExpect(status().isBadRequest());
    }
}
