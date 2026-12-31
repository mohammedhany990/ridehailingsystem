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

@Component
@RequiredArgsConstructor
public class NominatimClient {

    private final RestClient restClient;

    @Value("${nominatim.base-url:https://nominatim.openstreetmap.org}")
    private String nominatimBaseUrl;

    @Value("${nominatim.user-agent:ridehailing-system/1.0 (portfolio project)}")
    private String userAgent;

    /**
     * Reverse geocoding for the driver's sheet, which has to name a place in the language of the screen.
     *
     * <p>Nominatim is used for this because it answers the administrative parts (city, district,
     * country) in the language asked for - "Police Academy, 11528, Egypt" versus Photon's local-script
     * "باب اللوق". Photon remains the fallback in {@code MapService}, and search still goes through
     * both. Nominatim is a shared public service with a one-request-per-second policy, so MapService
     * caches each reverse by rounded coordinate and language.
     */
    public Optional<PlaceResult> reverse(double lat, double lng, String lang) {
        UriComponentsBuilder builder = UriComponentsBuilder.fromUriString(nominatimBaseUrl + "/reverse")
                .queryParam("format", "jsonv2")
                .queryParam("lat", lat)
                .queryParam("lon", lng)
                .queryParam("zoom", 14)
                .queryParam("addressdetails", 0);
        if (lang != null && !lang.isBlank()) {
            builder.queryParam("accept-language", lang);
        }
        JsonNode node = restClient.get()
                .uri(builder.build().toUriString())
                .header("User-Agent", userAgent)
                .header("Accept-Language", lang == null || lang.isBlank() ? "en,ar" : lang)
                .retrieve()
                .body(JsonNode.class);
        if (node == null) {
            return Optional.empty();
        }
        String displayName = node.path("display_name").asText("");
        double placeLat = node.path("lat").asDouble(lat);
        double placeLng = node.path("lon").asDouble(lng);
        if (displayName.isBlank()) {
            return Optional.empty();
        }
        String name = node.path("name").asText("");
        return Optional.of(PlaceResult.builder()
                .name(name.isBlank() ? displayName.split(",")[0].trim() : name)
                .displayName(displayName)
                .lat(placeLat)
                .lng(placeLng)
                .build());
    }

    public List<PlaceResult> search(String query, int limit) {
        return search(query, limit, null, null);
    }

    /** lat/lng (optional) only bias the ranking toward the rider's area; they never exclude results. */
    public List<PlaceResult> search(String query, int limit, Double biasLat, Double biasLng) {
        return search(query, limit, biasLat, biasLng, null);
    }

    /**
     * Search with the names asked for in the caller's language. Without this the provider answers in the
     * local script, which is how an English search for Giza came back as "الجيزة" and then travelled to an
     * English screen.
     */
    public List<PlaceResult> search(String query, int limit, Double biasLat, Double biasLng, String lang) {

        UriComponentsBuilder builder = UriComponentsBuilder.fromUriString(nominatimBaseUrl + "/search")
                .queryParam("q", query)
                .queryParam("format", "jsonv2")
                .queryParam("limit", limit)
                .queryParam("addressdetails", 0);
        if (lang != null && !lang.isBlank()) {
            builder.queryParam("accept-language", lang);
        }
        if (biasLat != null && biasLng != null) {
            // viewbox = left,top,right,bottom (lon,lat); bounded is left off so far-away places still appear.
            builder.queryParam("viewbox", (biasLng - 1.5) + "," + (biasLat + 1.5) + "," + (biasLng + 1.5) + "," + (biasLat - 1.5));
        }
        String url = builder.build().toUriString();

        JsonNode results = restClient.get()
                .uri(url)
                .header("User-Agent", userAgent)
                .header("Accept-Language", lang == null || lang.isBlank() ? "en,ar" : lang)
                .header("Accept-Language", "en,ar")
                .retrieve()
                .body(JsonNode.class);

        List<PlaceResult> places = new ArrayList<>();
        if (results == null || !results.isArray()) {
            return places;
        }
        for (JsonNode node : results) {
            double lat = node.path("lat").asDouble(Double.NaN);
            double lng = node.path("lon").asDouble(Double.NaN);
            String displayName = node.path("display_name").asText("");
            if (Double.isNaN(lat) || Double.isNaN(lng) || displayName.isBlank()) {
                continue;
            }
            String name = node.path("name").asText("");
            places.add(PlaceResult.builder()
                    .name(name.isBlank() ? displayName.split(",")[0].trim() : name)
                    .displayName(displayName)
                    .lat(lat)
                    .lng(lng)
                    .build());
        }
        return places;
    }
}
