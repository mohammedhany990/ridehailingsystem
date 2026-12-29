package com.ridehailing.paymentservice.client;

import com.fasterxml.jackson.databind.JsonNode;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * Reads the trips a driver actually drove in a period from ride-service.
 *
 * <p>ride-service owns the rides table, so it is the only place the route, the distance,
 * the start and end times and the cancellation side of a trip exist. Earnings money comes
 * from payment rows; these facts say which trips that money belongs to.</p>
 */
@Slf4j
@Component
public class RideEarningsClient {

    private final RestTemplate rest;
    private final String baseUrl;
    private final String internalToken;

    public RideEarningsClient(
            @Value("${app.internal.ride-base-url:}") String baseUrl,
            @Value("${app.internal.token:}") String internalToken) {
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(1000);
        factory.setReadTimeout(4000);
        this.rest = new RestTemplate(factory);
        this.baseUrl = baseUrl;
        this.internalToken = internalToken;
    }

    /** One trip of the driver, completed or cancelled, with the facts earnings needs. */
    public record TripFact(
            UUID rideId,
            String status,
            Instant requestedAt,
            Instant startedAt,
            Instant completedAt,
            Double distanceKm,
            String cancelledBy,
            Double pickupLat,
            Double pickupLng,
            Double dropoffLat,
            Double dropoffLng,
            String pickupAddress,
            String dropoffAddress
    ) {
    }

    public List<TripFact> trips(UUID driverId, LocalDate from, LocalDate to) {
        if (baseUrl == null || baseUrl.isBlank()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,
                    "Trip source is not configured, so earnings cannot be computed");
        }
        try {
            HttpHeaders headers = new HttpHeaders();
            if (internalToken != null && !internalToken.isBlank()) {
                headers.set("X-Internal-Token", internalToken);
            }
            String url = baseUrl + "/api/internal/rides/driver/" + driverId
                    + "?from=" + from + "&to=" + to;
            ResponseEntity<JsonNode> response = rest.exchange(
                    url, HttpMethod.GET, new HttpEntity<>(headers), JsonNode.class);
            JsonNode body = response.getBody();
            JsonNode data = body != null ? body.path("data") : null;
            List<TripFact> facts = new ArrayList<>();
            if (data == null || !data.isArray()) {
                return facts;
            }
            for (JsonNode node : data) {
                facts.add(new TripFact(
                        uuid(node, "rideId"),
                        text(node, "status"),
                        instant(node, "requestedAt"),
                        instant(node, "startedAt"),
                        instant(node, "completedAt"),
                        number(node, "distanceKm"),
                        text(node, "cancelledBy"),
                        number(node, "pickupLat"),
                        number(node, "pickupLng"),
                        number(node, "dropoffLat"),
                        number(node, "dropoffLng"),
                        text(node, "pickupAddress"),
                        text(node, "dropoffAddress")));
            }
            return facts;
        } catch (ResponseStatusException e) {
            throw e;
        } catch (Exception e) {
            log.warn("Could not read trips for driver {} from ride-service: {}", driverId, e.toString());
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,
                    "Trips could not be read, so earnings cannot be computed");
        }
    }

    private static String text(JsonNode node, String field) {
        JsonNode value = node.get(field);
        return value == null || value.isNull() ? null : value.asText();
    }

    private static UUID uuid(JsonNode node, String field) {
        String value = text(node, field);
        return value == null || value.isBlank() ? null : UUID.fromString(value);
    }

    private static Double number(JsonNode node, String field) {
        JsonNode value = node.get(field);
        return value == null || value.isNull() ? null : value.asDouble();
    }

    private static Instant instant(JsonNode node, String field) {
        String value = text(node, field);
        return value == null || value.isBlank() ? null : Instant.parse(value);
    }
}
