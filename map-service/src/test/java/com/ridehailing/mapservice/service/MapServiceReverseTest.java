package com.ridehailing.mapservice.service;

import com.ridehailing.mapservice.client.NominatimClient;
import com.ridehailing.mapservice.client.OsrmClient;
import com.ridehailing.mapservice.client.PhotonClient;
import com.ridehailing.mapservice.dto.PlaceResult;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.web.client.RestClientException;

import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyDouble;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class MapServiceReverseTest {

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
    void reversesThroughNominatimInTheLanguageAsked() {
        when(nominatim.reverse(anyDouble(), anyDouble(), eq("en"))).thenReturn(Optional.of(place("Police Academy")));
        assertThat(service.reversePlace(30.05, 31.24, "en")).isPresent();
        verify(nominatim).reverse(30.05, 31.24, "en");
        verify(photon, never()).reverse(anyDouble(), anyDouble(), anyString());
    }

    @Test
    void cachesTheAnswerPerCoordinateAndLanguage() {
        when(nominatim.reverse(anyDouble(), anyDouble(), anyString())).thenReturn(Optional.of(place("Police Academy")));
        service.reversePlace(30.0512, 31.2401, "en");
        service.reversePlace(30.0512, 31.2401, "en");
        service.reversePlace(30.0512, 31.2401, "ar");
        verify(nominatim, times(1)).reverse(30.0512, 31.2401, "en");
        verify(nominatim, times(1)).reverse(30.0512, 31.2401, "ar");
    }

    @Test
    void fallsBackToPhotonWhenNominatimAnswersNothing() {
        when(nominatim.reverse(anyDouble(), anyDouble(), anyString())).thenReturn(Optional.empty());
        when(photon.reverse(anyDouble(), anyDouble(), anyString())).thenReturn(Optional.of(place("bab el louk")));
        assertThat(service.reversePlace(30.05, 31.24, "en")).isPresent();
        verify(photon).reverse(30.05, 31.24, "en");
    }

    @Test
    void doesNotThrowWhenBothAnswerNothing() {
        when(nominatim.reverse(anyDouble(), anyDouble(), anyString())).thenThrow(new RestClientException("down"));
        when(photon.reverse(anyDouble(), anyDouble(), anyString())).thenReturn(Optional.empty());
        assertThat(service.reversePlace(30.05, 31.24, "en")).isEmpty();
    }

    @Test
    void doesNotCacheAFailedLookupSoItCanRecover() {
        when(nominatim.reverse(anyDouble(), anyDouble(), anyString()))
                .thenReturn(Optional.empty())
                .thenReturn(Optional.of(place("Police Academy")));
        when(photon.reverse(anyDouble(), anyDouble(), anyString())).thenReturn(Optional.empty());
        assertThat(service.reversePlace(30.07, 31.26, "en")).isEmpty();
        assertThat(service.reversePlace(30.07, 31.26, "en")).isPresent();
        verify(nominatim, times(2)).reverse(30.07, 31.26, "en");
    }
}
