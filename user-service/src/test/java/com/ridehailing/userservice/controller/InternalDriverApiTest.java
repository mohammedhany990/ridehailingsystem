package com.ridehailing.userservice.controller;

import com.ridehailing.userservice.security.filter.InternalTokenFilter;
import com.ridehailing.userservice.service.DriverAvailabilityService;
import com.ridehailing.userservice.service.DriverProfileService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.util.List;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class InternalDriverApiTest {

    private DriverProfileService driverProfileService;
    private DriverAvailabilityService driverAvailabilityService;
    private MockMvc mvc;
    private final UUID driverId = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        driverProfileService = mock(DriverProfileService.class);
        driverAvailabilityService = mock(DriverAvailabilityService.class);
        mvc = MockMvcBuilders
                .standaloneSetup(new InternalDriverController(driverProfileService, driverAvailabilityService))
                .addFilter(new InternalTokenFilter("test-internal-token"))
                .build();
    }

    @Test
    void startRideWithValidToken() throws Exception {
        mvc.perform(put("/api/internal/drivers/" + driverId + "/start-ride")
                        .header(InternalTokenFilter.HEADER, "test-internal-token"))
                .andExpect(status().isOk());
        verify(driverProfileService).startRide(eq(driverId));
    }

    @Test
    void markOfflineWithValidToken() throws Exception {
        mvc.perform(post("/api/internal/drivers/mark-offline")
                        .header(InternalTokenFilter.HEADER, "test-internal-token")
                        .contentType("application/json")
                        .content("[\"" + driverId + "\"]"))
                .andExpect(status().isOk());
        verify(driverProfileService).markDriversOffline(anyList());
    }

    @Test
    void rejectsMissingToken() throws Exception {
        mvc.perform(put("/api/internal/drivers/" + driverId + "/start-ride"))
                .andExpect(status().isUnauthorized());
        verify(driverProfileService, never()).startRide(eq(driverId));
    }

    @Test
    void rejectsWrongToken() throws Exception {
        mvc.perform(put("/api/internal/drivers/" + driverId + "/finish-ride")
                        .header(InternalTokenFilter.HEADER, "wrong"))
                .andExpect(status().isUnauthorized());
        verify(driverProfileService, never()).finishRide(eq(driverId));
    }

    @Test
    void unconfiguredTokenGives503() throws Exception {
        MockMvc unconfigured = MockMvcBuilders
                .standaloneSetup(new InternalDriverController(driverProfileService, driverAvailabilityService))
                .addFilter(new InternalTokenFilter(""))
                .build();
        unconfigured.perform(post("/api/internal/drivers/mark-offline")
                        .header(InternalTokenFilter.HEADER, "anything")
                        .contentType("application/json")
                        .content("[\"" + UUID.randomUUID() + "\"]"))
                .andExpect(status().isServiceUnavailable());
    }
}
