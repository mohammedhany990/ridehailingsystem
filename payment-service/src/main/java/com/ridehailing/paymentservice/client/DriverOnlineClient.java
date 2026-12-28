package com.ridehailing.paymentservice.client;

import com.fasterxml.jackson.databind.JsonNode;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.ResponseEntity;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestTemplate;

import java.time.LocalDate;
import java.util.UUID;

/**
 * Reads how long a driver was online in a period from user-service, which owns the driver
 * status transitions and therefore the online-session ledger.
 *
 * <p>Returns null when the figure cannot be read. Online time is never guessed from trip
 * duration: a driver who waits two hours for a fare earned those two hours.</p>
 */
@Slf4j
@Component
public class DriverOnlineClient {

    private final RestTemplate rest;
    private final String baseUrl;
    private final String internalToken;

    public DriverOnlineClient(
            @Value("${app.internal.user-base-url:}") String baseUrl,
            @Value("${app.internal.token:}") String internalToken) {
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(1000);
        factory.setReadTimeout(3000);
        this.rest = new RestTemplate(factory);
        this.baseUrl = baseUrl;
        this.internalToken = internalToken;
    }

    /** Online minutes for the driver in the period, or null when the figure is unavailable. */
    public Long onlineMinutes(UUID driverId, LocalDate from, LocalDate to) {
        if (baseUrl == null || baseUrl.isBlank()) {
            return null;
        }
        try {
            HttpHeaders headers = new HttpHeaders();
            if (internalToken != null && !internalToken.isBlank()) {
                headers.set("X-Internal-Token", internalToken);
            }
            String url = baseUrl + "/api/internal/drivers/" + driverId
                    + "/online-minutes?from=" + from + "&to=" + to;
            ResponseEntity<JsonNode> response = rest.exchange(
                    url, HttpMethod.GET, new HttpEntity<>(headers), JsonNode.class);
            JsonNode body = response.getBody();
            JsonNode data = body != null ? body.path("data") : null;
            if (data == null || data.path("minutes").isMissingNode() || data.path("minutes").isNull()) {
                return null;
            }
            return data.path("minutes").asLong();
        } catch (Exception e) {
            log.warn("Could not read online minutes for driver {}: {}", driverId, e.toString());
            return null;
        }
    }
}
