package com.ridehailing.mapservice.service;

import com.ridehailing.mapservice.client.NominatimClient;
import com.ridehailing.mapservice.client.OsrmClient;
import com.ridehailing.mapservice.client.PhotonClient;
import com.ridehailing.mapservice.dto.PlaceResult;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.web.client.RestClientException;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class MapServiceSearchTest {

    private NominatimClient nominatim;
    private PhotonClient photon;
    private MapService service;

    private static PlaceResult place(String name) {
        return PlaceResult.builder().name(name).displayName(name + ", Egypt").lat(30.0).lng(31.0).build();
    }

    @BeforeEach
    void setUp() {
        nominatim = Mockito.mock(NominatimClient.class);
        photon = Mockito.mock(PhotonClient.class);
        service = new MapService(Mockito.mock(OsrmClient.class), nominatim, photon);
    }

    @Test
    void usesPhotonAndCachesTheAnswer() {
        when(photon.search(anyString(), anyInt(), any(), any(), any())).thenReturn(List.of(place("Tahrir")));
        assertThat(service.searchPlaces("Tahrir", 5)).hasSize(1);
        assertThat(service.searchPlaces("tahrir", 5)).hasSize(1);
        verify(photon, times(1)).search(anyString(), anyInt(), any(), any(), any());
        verify(nominatim, never()).search(anyString(), anyInt(), any(), any(), any());
    }

    @Test
    void fallsBackToNominatimWhenPhotonFails() {
        when(photon.search(anyString(), anyInt(), any(), any(), any())).thenThrow(new RestClientException("503"));
        when(nominatim.search(anyString(), anyInt(), any(), any(), any())).thenReturn(List.of(place("Benha")));
        assertThat(service.searchPlaces("Benha", 5)).extracting(PlaceResult::getName).containsExactly("Benha");
    }

    @Test
    void reportsUnavailableOnlyWhenEveryProviderFails() {
        when(nominatim.search(anyString(), anyInt(), any(), any(), any())).thenThrow(new RestClientException("timeout"));
        when(photon.search(anyString(), anyInt(), any(), any(), any())).thenThrow(new RestClientException("timeout"));
        assertThatThrownBy(() -> service.searchPlaces("x1", 5)).isInstanceOf(PlaceSearchUnavailableException.class);
    }

    @Test
    void noMatchesIsAnEmptyListNotAnError() {
        when(nominatim.search(anyString(), anyInt(), any(), any(), any())).thenReturn(List.of());
        when(photon.search(anyString(), anyInt(), any(), any(), any())).thenReturn(List.of());
        assertThat(service.searchPlaces("zzzzqq", 5)).isEmpty();
    }

    @Test
    void reverseReturnsThePlaceOrEmptyNeverThrows() {
        when(photon.reverse(30.3, 31.3, null)).thenReturn(java.util.Optional.of(place("Shibin")));
        assertThat(service.reversePlace(30.3, 31.3)).isPresent();
        when(photon.reverse(30.3, 31.3, "en")).thenReturn(java.util.Optional.of(place("Shibin")));
        assertThat(service.reversePlace(30.3, 31.3, "en")).isPresent();
        org.mockito.Mockito.verify(photon).reverse(30.3, 31.3, "en");
        when(photon.reverse(1.0, 1.0, null)).thenThrow(new RestClientException("down"));
        assertThat(service.reversePlace(1.0, 1.0)).isEmpty();
    }

    @Test
    void asksForEachLanguageSeparately() {
        when(photon.search(anyString(), anyInt(), any(), any(), any())).thenReturn(List.of(place("Giza")));

        service.searchPlaces("Giza", 5, null, null, "en");
        service.searchPlaces("Giza", 5, null, null, "ar");

        // The language is part of the cache key: an English answer must not be served to an Arabic request.
        verify(photon, times(2)).search(anyString(), anyInt(), any(), any(), any());
        verify(photon).search(eq("Giza"), eq(5), isNull(), isNull(), eq("en"));
        verify(photon).search(eq("Giza"), eq(5), isNull(), isNull(), eq("ar"));
    }
}
