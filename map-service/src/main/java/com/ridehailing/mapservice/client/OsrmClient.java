package com.ridehailing.mapservice.client;


import com.ridehailing.mapservice.dto.OsrmResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

@Component
@RequiredArgsConstructor
public class OsrmClient {

    private final RestClient restClient;

    @Value("${osrm.base-url}")
    private String osrmBaseUrl;

    @Value("${osrm.fallback-base-url:https://routing.openstreetmap.de/routed-car}")
    private String osrmFallbackBaseUrl;

    public OsrmResponse getRoute(
            double pickupLat,
            double pickupLng,
            double dropoffLat,
            double dropoffLng
    ) {

        RuntimeException failure = null;
        for (String base : new String[]{osrmBaseUrl, osrmFallbackBaseUrl}) {
            if (base == null || base.isBlank()) continue;
            try {
                OsrmResponse res = fetch(base, pickupLat, pickupLng, dropoffLat, dropoffLng);
                if (res != null && res.getRoutes() != null && !res.getRoutes().isEmpty()) return res;
                failure = new IllegalStateException("No route returned by " + base);
            } catch (RuntimeException e) {
                failure = e;
                org.slf4j.LoggerFactory.getLogger(OsrmClient.class).warn("Routing provider {} failed: {}", base, e.toString());
            }
        }
        throw failure != null ? failure : new IllegalStateException("No routing provider configured");
    }

    private OsrmResponse fetch(String base, double pickupLat, double pickupLng, double dropoffLat, double dropoffLng) {
        String url =
                base +
                        "/route/v1/driving/"
                        + pickupLng + "," + pickupLat +
                        ";" +
                        dropoffLng + "," + dropoffLat +
                        "?overview=full&geometries=geojson&alternatives=3";

        return restClient.get()
                .uri(url)
                .retrieve()
                .body(OsrmResponse.class);
    }
}
