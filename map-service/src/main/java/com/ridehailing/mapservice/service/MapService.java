package com.ridehailing.mapservice.service;


import com.ridehailing.mapservice.client.NominatimClient;
import com.ridehailing.mapservice.client.OsrmClient;
import com.ridehailing.mapservice.dto.OsrmResponse;
import com.ridehailing.mapservice.dto.PlaceResult;
import com.ridehailing.mapservice.dto.RouteInfo;
import com.ridehailing.mapservice.dto.RouteRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.util.List;

@Service
@RequiredArgsConstructor
public class MapService {

    private final OsrmClient osrmClient;
    private final NominatimClient nominatimClient;

    public RouteInfo calculateRoute( RouteRequest request) {

        OsrmResponse response =
                osrmClient.getRoute(
                        request.getPickupLat(),
                        request.getPickupLng(),
                        request.getDropoffLat(),
                        request.getDropoffLng()
                );

        OsrmResponse.Route route =
                response.getRoutes().get(0);

        return RouteInfo.builder()
                .distanceKm(route.getDistance() / 1000.0)
                .durationMinutes(route.getDuration() / 60.0)
                .geometry(route.getGeometry() != null ? route.getGeometry().getCoordinates() : null)
                .build();
    }

    public List<PlaceResult> searchPlaces(String query, int limit) {
        return nominatimClient.search(query, limit);
    }
}
