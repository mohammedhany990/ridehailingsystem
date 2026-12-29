package com.ridehailing.mapservice.client;

import com.fasterxml.jackson.databind.JsonNode;
import com.ridehailing.mapservice.dto.PlaceResult;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.util.UriComponentsBuilder;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.StringJoiner;

/** Fallback geocoder (OpenStreetMap data via Photon) used when Nominatim is blocked, slow or rate limited. */
@Component
@RequiredArgsConstructor
public class PhotonClient {

    /** Photon answers only these language codes; anything else is rejected, so the default (local names) is asked for. */
    private static final java.util.Set<String> SUPPORTED_LANGUAGES = java.util.Set.of("de", "en", "fr");

    private final RestClient restClient;

    @Value("${photon.base-url:https://photon.komoot.io}")
    private String baseUrl;

    @Value("${nominatim.user-agent:ridehailing-system/1.0 (portfolio project)}")
    private String userAgent;

    public List<PlaceResult> search(String query, int limit) {
        return search(query, limit, null, null);
    }

    public List<PlaceResult> search(String query, int limit, Double biasLat, Double biasLng) {
        UriComponentsBuilder builder = UriComponentsBuilder.fromUriString(baseUrl + "/api/")
                .queryParam("q", query)
                .queryParam("limit", limit);
        if (biasLat != null && biasLng != null) {
            builder.queryParam("lat", biasLat).queryParam("lon", biasLng);
        }
        String url = builder.build().toUriString();

        JsonNode root = restClient.get()
                .uri(url)
                .header("User-Agent", userAgent)
                .retrieve()
                .body(JsonNode.class);

        return parseFeatures(root);
    }

    /** Human readable label for a point, or empty when nothing is known there. */
    public Optional<PlaceResult> reverse(double lat, double lng) {
        return reverse(lat, lng, null);
    }

    /** The same label, asked for in a language the provider speaks when one is given. */
    public Optional<PlaceResult> reverse(double lat, double lng, String lang) {
        UriComponentsBuilder builder = UriComponentsBuilder.fromUriString(baseUrl + "/reverse")
                .queryParam("lat", lat)
                .queryParam("lon", lng)
                .queryParam("limit", 1);
        if (lang != null && SUPPORTED_LANGUAGES.contains(lang)) {
            builder.queryParam("lang", lang);
        }
        String url = builder.build().toUriString();
        JsonNode root = restClient.get()
                .uri(url)
                .header("User-Agent", userAgent)
                .retrieve()
                .body(JsonNode.class);
        List<PlaceResult> found = parseFeatures(root);
        return found.isEmpty() ? Optional.empty() : Optional.of(found.get(0));
    }

    private List<PlaceResult> parseFeatures(JsonNode root) {
        List<PlaceResult> places = new ArrayList<>();
        JsonNode features = root == null ? null : root.path("features");
        if (features == null || !features.isArray()) {
            return places;
        }
        for (JsonNode f : features) {
            JsonNode coords = f.path("geometry").path("coordinates");
            JsonNode p = f.path("properties");
            if (!coords.isArray() || coords.size() < 2) {
                continue;
            }
            double lng = coords.get(0).asDouble(Double.NaN);
            double lat = coords.get(1).asDouble(Double.NaN);
            String name = p.path("name").asText("");
            if (Double.isNaN(lat) || Double.isNaN(lng) || name.isBlank()) {
                continue;
            }
            StringJoiner display = new StringJoiner(", ");
            display.add(name);
            for (String key : new String[]{"street", "district", "city", "state", "country"}) {
                String v = p.path(key).asText("");
                if (!v.isBlank() && !v.equals(name)) {
                    display.add(v);
                }
            }
            places.add(PlaceResult.builder()
                    .name(name)
                    .displayName(display.toString())
                    .lat(lat)
                    .lng(lng)
                    .build());
        }
        return places;
    }
}
