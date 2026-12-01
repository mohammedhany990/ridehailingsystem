package com.ridehailing.mapservice.service;

import com.ridehailing.mapservice.client.NominatimClient;
import com.ridehailing.mapservice.client.OsrmClient;
import com.ridehailing.mapservice.client.PhotonClient;
import com.ridehailing.mapservice.dto.RouteInfo;
import com.ridehailing.mapservice.dto.RouteRequest;
import org.junit.jupiter.api.Test;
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
}
