package com.ridehailing.authservice.controller;

import com.ridehailing.authservice.entity.Role;
import com.ridehailing.authservice.entity.User;
import com.ridehailing.authservice.repository.UserRepository;
import com.ridehailing.authservice.security.filter.InternalTokenFilter;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.util.Optional;
import java.util.UUID;

import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class InternalUsersApiTest {

    private UserRepository userRepository;
    private MockMvc mvc;
    private final UUID userId = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        userRepository = mock(UserRepository.class);
        mvc = MockMvcBuilders
                .standaloneSetup(new InternalUsersController(userRepository))
                .addFilter(new InternalTokenFilter("test-internal-token"))
                .build();
    }

    @Test
    void returnsUserWithValidToken() throws Exception {
        User user = User.builder()
                .id(userId).name("Rider Name").email("rider@test.com")
                .role(Role.RIDER).enabled(true).rating(4.7).build();
        when(userRepository.findById(userId)).thenReturn(Optional.of(user));

        mvc.perform(get("/api/internal/users/" + userId)
                        .header(InternalTokenFilter.HEADER, "test-internal-token"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.email").value("rider@test.com"))
                .andExpect(jsonPath("$.data.name").value("Rider Name"))
                .andExpect(jsonPath("$.data.rating").value(4.7));
    }

    @Test
    void rejectsMissingToken() throws Exception {
        mvc.perform(get("/api/internal/users/" + userId))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void rejectsWrongToken() throws Exception {
        mvc.perform(get("/api/internal/users/" + userId)
                        .header(InternalTokenFilter.HEADER, "wrong"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void unconfiguredTokenGives503() throws Exception {
        MockMvc unconfigured = MockMvcBuilders
                .standaloneSetup(new InternalUsersController(userRepository))
                .addFilter(new InternalTokenFilter(""))
                .build();
        unconfigured.perform(get("/api/internal/users/" + userId)
                        .header(InternalTokenFilter.HEADER, "anything"))
                .andExpect(status().isServiceUnavailable());
    }
}
