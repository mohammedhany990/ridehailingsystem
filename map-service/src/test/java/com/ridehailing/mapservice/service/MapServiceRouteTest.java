package com.ridehailing.mapservice.service;

import com.ridehailing.mapservice.client.NominatimClient;
import com.ridehailing.mapservice.client.OsrmClient;
import com.ridehailing.mapservice.client.PhotonClient;
import com.ridehailing.mapservice.dto.RouteInfo;
import com.ridehailing.mapservice.dto.RouteRequest;
import com.ridehailing.mapservice.dto.OsrmResponse;
import org.junit.jupiter.api.Test;

import java.util.List;
import org.mockito.Mockito;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyDouble;
import static org.mockito.Mockito.when;

class MapServiceRouteTest {

    @Test
    void fallsBackToEstimateWhenProvidersFail() {
        OsrmClient osrm = Mockito.mock(OsrmClient.class);
        when(osrm.getRoute(anyDouble(), anyDouble(), anyDouble(), anyDouble())).thenThrow(new IllegalStateException("down"));
        MapService svc = new MapService(osrm, Mockito.mock(NominatimClient.class), Mockito.mock(PhotonClient.class));
        RouteInfo info = svc.calculateRoute(RouteRequest.builder().pickupLat(30.2).pickupLng(31.3).dropoffLat(30.04).dropoffLng(31.24).build());
        assertThat(info.getDistanceKm()).isBetween(20.0, 30.0);
        assertThat(info.getGeometry()).hasSize(2);
        assertThat(info.getDurationMinutes()).isPositive();
    }

    private static OsrmResponse.Route osrmRoute(double meters, double seconds) {
        OsrmResponse.Route r = new OsrmResponse.Route();
        r.setDistance(meters);
        r.setDuration(seconds);
        OsrmResponse.Geometry g = new OsrmResponse.Geometry();
        g.setCoordinates(List.of(List.of(31.3, 30.2), List.of(31.31, 30.21)));
        r.setGeometry(g);
        return r;
    }

    private MapService serviceReturning(OsrmResponse.Route... routes) {
        OsrmClient osrm = Mockito.mock(OsrmClient.class);
        when(osrm.getRoute(anyDouble(), anyDouble(), anyDouble(), anyDouble()))
                .thenReturn(OsrmResponse.builder().routes(List.of(routes)).build());
        return new MapService(osrm, Mockito.mock(NominatimClient.class), Mockito.mock(PhotonClient.class));
    }

    private static RouteRequest request(Integer index) {
        return RouteRequest.builder().pickupLat(30.2).pickupLng(31.3).dropoffLat(30.3).dropoffLng(31.3).routeIndex(index).build();
    }

    @Test
    void returnsEveryAlternativeAndTheFirstIsTheDefault() {
        MapService svc = serviceReturning(osrmRoute(4240, 624), osrmRoute(10300, 1140));
        List<RouteInfo> routes = svc.calculateRoutes(request(null));
        assertThat(routes).hasSize(2);
        assertThat(routes.get(1).getDistanceKm()).isEqualTo(10.3);
        assertThat(svc.selectedIndex(request(null), routes)).isZero();
        assertThat(svc.calculateRoute(request(null)).getDistanceKm()).isEqualTo(4.24);
    }

    @Test
    void chosenRouteIndexSelectsThatAlternative() {
        MapService svc = serviceReturning(osrmRoute(4240, 624), osrmRoute(10300, 1140));
        assertThat(svc.calculateRoute(request(1)).getDistanceKm()).isEqualTo(10.3);
    }

    @Test
    void outOfRangeRouteIndexFallsBackToTheFirstRoute() {
        MapService svc = serviceReturning(osrmRoute(4240, 624));
        assertThat(svc.calculateRoute(request(2)).getDistanceKm()).isEqualTo(4.24);
        assertThat(svc.calculateRoutes(request(2))).hasSize(1);
    }

    @Test
    void neverReturnsMoreThanThreeRoutes() {
        MapService svc = serviceReturning(osrmRoute(1000, 60), osrmRoute(2000, 120), osrmRoute(3000, 180), osrmRoute(4000, 240));
        assertThat(svc.calculateRoutes(request(null))).hasSize(3);
    }
}
