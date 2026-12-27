package com.ridehailing.notificationservice.service;

import com.fasterxml.jackson.databind.JsonNode;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestTemplate;

import java.util.Optional;
import java.util.UUID;

@Slf4j
@Component
public class UserContactClient {

    private final RestTemplate rest = new RestTemplate();
    private final String baseUrl;
    private final String internalToken;

    public UserContactClient(
            @Value("${app.internal.auth-base-url:}") String baseUrl,
            @Value("${app.internal.token:}") String internalToken) {
        this.baseUrl = baseUrl;
        this.internalToken = internalToken;
    }

    public record UserContact(String email, String name, String language) {
    }

    public Optional<UserContact> findContact(UUID userId) {
        if (baseUrl == null || baseUrl.isBlank() || internalToken == null || internalToken.isBlank()) {
            return Optional.empty();
        }
        try {
            HttpHeaders headers = new HttpHeaders();
            headers.set("X-Internal-Token", internalToken);
            ResponseEntity<JsonNode> response = rest.exchange(
                    baseUrl + "/api/internal/users/" + userId,
                    HttpMethod.GET, new HttpEntity<>(headers), JsonNode.class);
            JsonNode data = response.getBody() != null ? response.getBody().path("data") : null;
            if (data == null || data.path("email").isMissingNode() || data.path("email").asText().isBlank()) {
                return Optional.empty();
            }
            return Optional.of(new UserContact(data.path("email").asText(), data.path("name").asText(""), data.path("language").asText("en")));
        } catch (Exception e) {
            log.warn("Could not look up contact for user {}: {}", userId, e.getMessage());
            return Optional.empty();
        }
    }
}
