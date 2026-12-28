package com.ridehailing.paymentservice.client;

import com.fasterxml.jackson.databind.JsonNode;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpMethod;
import org.springframework.http.ResponseEntity;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestTemplate;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

/**
 * Turns a trip's pickup and dropoff coordinates into the place names a driver recognises.
 *
 * <p>Rides store coordinates, not addresses, so the label is read back from map-service
 * (Photon reverse geocoding). When a place cannot be resolved the coordinate pair is used
 * instead: it is still the truth about where the trip started and ended, unlike an invented
 * street name. Lookups are cached, deduplicated and bounded so a page of trips stays fast.</p>
 */
@Slf4j
@Component
public class PlaceLabelClient {

    private static final int MAX_CACHE_ENTRIES = 4000;
    private static final long BUDGET_MILLIS = 2000;

    private final RestTemplate rest;
    private final String baseUrl;
    private final boolean enabled;
    private final Map<String, String> cache = new ConcurrentHashMap<>();

    public PlaceLabelClient(
            @Value("${app.internal.map-base-url:}") String baseUrl,
            @Value("${app.earnings.geocoding.enabled:true}") boolean enabled) {
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(800);
        factory.setReadTimeout(1200);
        this.rest = new RestTemplate(factory);
        this.baseUrl = baseUrl;
        this.enabled = enabled;
    }

    public record Coordinate(double lat, double lng) {
    }

    /** Key a label is cached and looked up under, rounded to ~11 m. */
    public static String key(Double lat, Double lng) {
        if (lat == null || lng == null) {
            return null;
        }
        return BigDecimal.valueOf(lat).setScale(4, RoundingMode.HALF_UP).toPlainString()
                + "," + BigDecimal.valueOf(lng).setScale(4, RoundingMode.HALF_UP).toPlainString();
    }

    /**
     * Resolves every coordinate it can within the budget. Missing entries simply stay out of
     * the returned map; callers fall back to {@link #key(Double, Double)}.
     */
    public Map<String, String> resolve(List<Coordinate> coordinates) {
        Map<String, String> resolved = new HashMap<>();
        if (!enabled || baseUrl == null || baseUrl.isBlank()) {
            return resolved;
        }
        List<Coordinate> missing = coordinates.stream()
                .filter(Objects::nonNull)
                .distinct()
                .filter(c -> !cache.containsKey(key(c.lat(), c.lng())))
                .limit(60)
                .toList();
        if (!missing.isEmpty()) {
            fetchAll(missing);
        }
        for (Coordinate coordinate : coordinates) {
            if (coordinate == null) {
                continue;
            }
            String label = cache.get(key(coordinate.lat(), coordinate.lng()));
            if (label != null) {
                resolved.put(key(coordinate.lat(), coordinate.lng()), label);
            }
        }
        return resolved;
    }

    private void fetchAll(List<Coordinate> missing) {
        try (ExecutorService executor = Executors.newVirtualThreadPerTaskExecutor()) {
            List<Future<?>> futures = new java.util.ArrayList<>();
            for (Coordinate coordinate : missing) {
                futures.add(executor.submit(() -> fetch(coordinate)));
            }
            for (Future<?> future : futures) {
                try {
                    future.get(BUDGET_MILLIS, TimeUnit.MILLISECONDS);
                } catch (Exception e) {
                    future.cancel(true);
                }
            }
        }
    }

    private void fetch(Coordinate coordinate) {
        try {
            String url = baseUrl + "/api/maps/reverse?lat=" + coordinate.lat() + "&lng=" + coordinate.lng();
            ResponseEntity<JsonNode> response = rest.exchange(url, HttpMethod.GET, null, JsonNode.class);
            JsonNode body = response.getBody();
            JsonNode results = body != null ? body.path("data").path("results") : null;
            if (results == null || !results.isArray() || results.isEmpty()) {
                return;
            }
            JsonNode first = results.get(0);
            String label = first.path("displayName").asText("");
            if (label.isBlank()) {
                label = first.path("name").asText("");
            }
            if (!label.isBlank()) {
                if (cache.size() > MAX_CACHE_ENTRIES) {
                    cache.clear();
                }
                cache.put(key(coordinate.lat(), coordinate.lng()), label);
            }
        } catch (Exception e) {
            log.debug("Reverse geocoding failed for {},{}: {}", coordinate.lat(), coordinate.lng(), e.toString());
        }
    }
}
