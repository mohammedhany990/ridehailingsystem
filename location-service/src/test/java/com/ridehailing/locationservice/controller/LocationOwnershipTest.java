package com.ridehailing.locationservice.controller;

import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class LocationOwnershipTest {

    private Jwt jwtFor(String userId) {
        return new Jwt("t", Instant.now(), Instant.now().plusSeconds(60),
                Map.of("alg", "none"), Map.of("userId", userId, "sub", "x@y.z"));
    }

    @Test
    void driverCanManageOwnLocation() {
        assertThatCode(() -> LocationController.requireSelf(jwtFor("d-1"), "d-1")).doesNotThrowAnyException();
    }

    @Test
    void anotherUserCannotSpoofOrRemoveSomeoneElsesLocation() {
        assertThatThrownBy(() -> LocationController.requireSelf(jwtFor("d-2"), "d-1"))
                .isInstanceOf(ResponseStatusException.class);
    }

    @Test
    void missingTokenIsRejected() {
        assertThatThrownBy(() -> LocationController.requireSelf(null, "d-1"))
                .isInstanceOf(ResponseStatusException.class);
    }
}
