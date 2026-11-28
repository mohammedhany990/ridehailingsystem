package com.ridehailing.paymentservice.config;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest(
        classes = WebhookSecurityChainTest.TestApp.class,
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = "jwt.secret=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA")
class WebhookSecurityChainTest {

    @Autowired
    private TestRestTemplate rest;

    @Test
    void webhookPostWithoutJwtIsNotRejectedBySecurity() {
        ResponseEntity<String> response = rest.postForEntity("/api/payments/webhook", "{}", String.class);
        assertThat(response.getStatusCode()).isNotIn(HttpStatus.UNAUTHORIZED, HttpStatus.FORBIDDEN);
    }

    @Test
    void unmappedPublicPathReturns404NotMasked401() {
        ResponseEntity<String> response = rest.getForEntity("/actuator/no-such-endpoint", String.class);
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
    }

    @Test
    void protectedEndpointStillRequiresJwt() {
        ResponseEntity<String> response = rest.getForEntity("/api/payments/me", String.class);
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    @SpringBootApplication
    @Import({SecurityConfig.class, JwtConfig.class, WebhookSecurityChainTest.ProbeController.class})
    static class TestApp {
    }

    @RestController
    static class ProbeController {
        @PostMapping("/api/payments/webhook")
        String webhook() {
            return "ok";
        }
    }
}
