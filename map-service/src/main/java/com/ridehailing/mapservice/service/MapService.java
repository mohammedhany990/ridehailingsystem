package com.ridehailing.mapservice.service;


import com.ridehailing.mapservice.client.NominatimClient;
import com.ridehailing.mapservice.client.OsrmClient;
import com.ridehailing.mapservice.client.PhotonClient;
import com.ridehailing.mapservice.dto.OsrmResponse;
import com.ridehailing.mapservice.dto.PlaceResult;
import com.ridehailing.mapservice.dto.RouteInfo;
import com.ridehailing.mapservice.dto.RouteRequest;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Optional;
import java.util.Locale;
import java.util.concurrent.ConcurrentHashMap;

@Slf4j
@Service
@RequiredArgsConstructor
public class MapService {

    private final OsrmClient osrmClient;
    private final NominatimClient nominatimClient;
    private final PhotonClient photonClient;

    private static final long CACHE_TTL_MS = 10 * 60 * 1000L;
    private static final int CACHE_MAX = 500;
    private static final int MAX_ROUTES = 3;

    private record Cached(List<PlaceResult> results, long at) {}

    private final ConcurrentHashMap<String, Cached> searchCache = new ConcurrentHashMap<>();
    private record CachedPlace(Optional<PlaceResult> place, long at) {}

    private final ConcurrentHashMap<String, CachedPlace> reverseCache = new ConcurrentHashMap<>();

    public RouteInfo calculateRoute(RouteRequest request) {
        List<RouteInfo> routes = calculateRoutes(request);
        return routes.get(selectedIndex(request, routes));
    }

    public List<RouteInfo> calculateRoutes(RouteRequest request) {
        try {
            OsrmResponse response = osrmClient.getRoute(
                    request.getPickupLat(), request.getPickupLng(),
                    request.getDropoffLat(), request.getDropoffLng());
            List<RouteInfo> routes = response.getRoutes().stream()
                    .limit(MAX_ROUTES)
                    .map(route -> RouteInfo.builder()
                            .distanceKm(route.getDistance() / 1000.0)
                            .durationMinutes(route.getDuration() / 60.0)
                            .geometry(route.getGeometry() != null ? route.getGeometry().getCoordinates() : null)
                            .build())
                    .toList();
            if (routes.isEmpty()) throw new IllegalStateException("No routes returned");
            return routes;
        } catch (Exception e) {
            log.warn("Routing providers unavailable, using straight-line estimate: {}", e.toString());
            return List.of(estimateRoute(request));
        }
    }

    public int selectedIndex(RouteRequest request, List<RouteInfo> routes) {
        Integer wanted = request.getRouteIndex();
        if (wanted == null || wanted < 0 || wanted >= routes.size()) return 0;
        return wanted;
    }

    static RouteInfo estimateRoute(RouteRequest r) {
        double rad = Math.PI / 180;
        double dLat = (r.getDropoffLat() - r.getPickupLat()) * rad;
        double dLng = (r.getDropoffLng() - r.getPickupLng()) * rad;
        double h = Math.pow(Math.sin(dLat / 2), 2)
                + Math.cos(r.getPickupLat() * rad) * Math.cos(r.getDropoffLat() * rad) * Math.pow(Math.sin(dLng / 2), 2);
        double straightKm = 12742 * Math.asin(Math.sqrt(h));
        double roadKm = straightKm * 1.3;
        return RouteInfo.builder()
                .distanceKm(roadKm)
                .durationMinutes(Math.max(1, roadKm / 35.0 * 60.0))
                .geometry(List.of(
                        List.of(r.getPickupLng(), r.getPickupLat()),
                        List.of(r.getDropoffLng(), r.getDropoffLat())))
                .build();
    }

    /**
     * Photon first (built for search-as-you-type, OpenStreetMap data), Nominatim as fallback.
     * Throws {@link PlaceSearchUnavailableException} only when every provider failed, so callers can tell
     * "no places match" from "search is down".
     */
    public List<PlaceResult> searchPlaces(String query, int limit) {
        return searchPlaces(query, limit, null, null);
    }

    public List<PlaceResult> searchPlaces(String query, int limit, Double lat, Double lng) {
        return searchPlaces(query, limit, lat, lng, null);
    }

    public List<PlaceResult> searchPlaces(String query, int limit, Double lat, Double lng, String lang) {
        String area = (lat != null && lng != null) ? Math.round(lat * 2) + ":" + Math.round(lng * 2) : "-";
        // The language belongs in the key: without it a search answered in one language is handed back to
        // a request in the other, which is how a name in the wrong script reached a screen.
        String language = lang == null ? "" : lang.toLowerCase(Locale.ROOT);
        String key = query.toLowerCase(Locale.ROOT) + "|" + limit + "|" + area + "|" + language;
        Cached hit = searchCache.get(key);
        if (hit != null && System.currentTimeMillis() - hit.at() < CACHE_TTL_MS) {
            return hit.results();
        }
        Exception photonFailure = null;
        List<PlaceResult> results = null;
        try {
            results = photonClient.search(query, limit, lat, lng, lang);
        } catch (Exception e) {
            photonFailure = e;
            log.warn("Photon search failed for '{}': {}", query, e.toString());
        }
        if (results == null || results.isEmpty()) {
            try {
                List<PlaceResult> fallback = nominatimClient.search(query, limit, lat, lng, lang);
                if (!fallback.isEmpty() || results == null) {
                    results = fallback;
                }
            } catch (Exception e) {
                log.warn("Nominatim search failed for '{}': {}", query, e.toString());
                if (photonFailure != null) {
                    throw new PlaceSearchUnavailableException("Place search is unavailable", photonFailure);
                }
            }
        }
        if (results == null) {
            results = List.of();
        }
        if (searchCache.size() >= CACHE_MAX) {
            searchCache.clear();
        }
        if (photonFailure == null || !results.isEmpty()) {
            searchCache.put(key, new Cached(results, System.currentTimeMillis()));
        }
        return results;
    }

    /** Name of the place at a point (for "is this where you are?"); empty when no provider knows it. */
    public Optional<PlaceResult> reversePlace(double lat, double lng) {
        return reversePlace(lat, lng, null);
    }

    public Optional<PlaceResult> reversePlace(double lat, double lng, String lang) {
        // The same ride is looked at again and again (the driver opens the sheet, closes it, the poll
        // refreshes it) and the reverse geocoder is a shared public service with a one-request-per-second
        // policy. A throttled answer would reach the screen as a missing part, so the answer is kept per
        // rounded coordinate and language for the same window as a search.
        String key = String.format(Locale.ROOT, "%.4f,%.4f,%s", lat, lng, lang == null ? "" : lang.toLowerCase(Locale.ROOT));
        CachedPlace hit = reverseCache.get(key);
        if (hit != null && System.currentTimeMillis() - hit.at() < CACHE_TTL_MS) {
            return hit.place();
        }
        Optional<PlaceResult> resolved = resolveReverse(lat, lng, lang);
        // only a real answer is kept: caching a failure would pin "no address" on that coordinate for
        // the whole window, so a throttled lookup would outlive the throttle on the driver's screen
        if (resolved.isPresent()) {
            if (reverseCache.size() >= CACHE_MAX) {
                evictOldestReverse();
            }
            reverseCache.put(key, new CachedPlace(resolved, System.currentTimeMillis()));
        }
        return resolved;
    }

    /** Drops expired entries first, then the single oldest, so the next requests do not all miss at once. */
    private void evictOldestReverse() {
        long now = System.currentTimeMillis();
        reverseCache.entrySet().removeIf((entry) -> now - entry.getValue().at() >= CACHE_TTL_MS);
        if (reverseCache.size() < CACHE_MAX) {
            return;
        }
        String oldestKey = null;
        long oldest = Long.MAX_VALUE;
        for (var entry : reverseCache.entrySet()) {
            if (entry.getValue().at() < oldest) {
                oldest = entry.getValue().at();
                oldestKey = entry.getKey();
            }
        }
        if (oldestKey != null) {
            reverseCache.remove(oldestKey);
        }
    }

    private Optional<PlaceResult> resolveReverse(double lat, double lng, String lang) {
        if (lang != null && !lang.isBlank()) {
            try {
                Optional<PlaceResult> localized = nominatimClient.reverse(lat, lng, lang);
                if (localized.isPresent()) {
                    return localized;
                }
            } catch (Exception e) {
                log.warn("Nominatim reverse failed for {},{}: {}", lat, lng, e.toString());
            }
        }
        try {
            return photonClient.reverse(lat, lng, lang);
        } catch (Exception e) {
            log.warn("Photon reverse failed for {},{}: {}", lat, lng, e.toString());
            return Optional.empty();
        }
    }
}
