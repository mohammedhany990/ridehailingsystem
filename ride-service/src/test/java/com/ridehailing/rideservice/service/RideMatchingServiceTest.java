package com.ridehailing.rideservice.service;

import com.ridehailing.rideservice.client.LocationServiceClient;
import com.ridehailing.rideservice.client.dto.LocationApiResponse;
import com.ridehailing.rideservice.client.dto.NearbyDriversResponse;
import com.ridehailing.rideservice.exception.NoAvailableDriverException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class RideMatchingServiceTest {

    @Mock LocationServiceClient locationServiceClient;
    @Mock RideRemoteService rideRemoteService;
    @InjectMocks RideMatchingService service;

    private static NearbyDriversResponse near(UUID id, double km) {
        return NearbyDriversResponse.builder().driverId(id.toString()).distanceKm(km).build();
    }

    private void nearby(UUID... ids) {
        LocationApiResponse<List<NearbyDriversResponse>> response = new LocationApiResponse<>();
        response.setSuccess(true);
        response.setData(java.util.stream.IntStream.range(0, ids.length).mapToObj(i -> near(ids[i], i + 1.0)).toList());
        when(locationServiceClient.getNearbyDrivers(anyString(), any())).thenReturn(response);
    }

    @Test
    void onlyDriversWithTheRequestedVehicleTypeAreCandidates() {
        UUID moto = UUID.randomUUID();
        UUID car = UUID.randomUUID();
        UUID comfort = UUID.randomUUID();
        nearby(moto, car, comfort);
        when(rideRemoteService.driverVehicleTypes(anyList()))
                .thenReturn(Map.of(moto, "MOTO", car, "STANDARD", comfort, "COMFORT"));

        assertThat(service.findNearbyDrivers(30.0, 31.0, 5.0, "Bearer t", 5, "MOTO")).containsExactly(moto);
        assertThat(service.findNearbyDrivers(30.0, 31.0, 5.0, "Bearer t", 5, "standard")).containsExactly(car);
    }

    @Test
    void driversWithoutAVehicleAreNeverCandidates() {
        UUID noVehicle = UUID.randomUUID();
        nearby(noVehicle);
        when(rideRemoteService.driverVehicleTypes(anyList())).thenReturn(Map.of());

        assertThatThrownBy(() -> service.findNearbyDrivers(30.0, 31.0, 5.0, "Bearer t", 5, "STANDARD"))
                .isInstanceOf(NoAvailableDriverException.class);
    }

    @Test
    void noDriverOfTheRequestedTypeGivesATypedMessage() {
        UUID car = UUID.randomUUID();
        nearby(car);
        when(rideRemoteService.driverVehicleTypes(anyList())).thenReturn(Map.of(car, "STANDARD"));

        assertThatThrownBy(() -> service.findNearbyDrivers(30.0, 31.0, 5.0, "Bearer t", 5, "MOTO"))
                .isInstanceOf(NoAvailableDriverException.class)
                .hasMessageContaining("MOTO");
    }

    @Test
    void nearestMatchingDriversAreKeptUpToTheBatchSize() {
        UUID a = UUID.randomUUID();
        UUID b = UUID.randomUUID();
        UUID c = UUID.randomUUID();
        nearby(a, b, c);
        when(rideRemoteService.driverVehicleTypes(anyList())).thenReturn(Map.of(a, "XL", b, "XL", c, "XL"));

        assertThat(service.findNearbyDrivers(30.0, 31.0, 5.0, "Bearer t", 2, "XL")).containsExactly(a, b);
    }
}
