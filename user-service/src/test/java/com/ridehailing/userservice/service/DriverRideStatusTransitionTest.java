package com.ridehailing.userservice.service;

import com.ridehailing.userservice.entity.DriverProfile;
import com.ridehailing.userservice.entity.DriverStatus;
import com.ridehailing.userservice.repository.DriverProfileRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class DriverRideStatusTransitionTest {

    @Mock DriverProfileRepository driverProfileRepository;
    @InjectMocks DriverProfileService service;

    private DriverProfile driver(UUID user, DriverStatus status) {
        DriverProfile d = DriverProfile.builder().userId(user).status(status).build();
        when(driverProfileRepository.findByUserId(user)).thenReturn(Optional.of(d));
        return d;
    }

    @Test
    void startRideTwiceStaysOnRide() {
        UUID u = UUID.randomUUID();
        DriverProfile d = driver(u, DriverStatus.ON_RIDE);
        assertThat(service.startRide(u).isSuccess()).isTrue();
        assertThat(d.getStatus()).isEqualTo(DriverStatus.ON_RIDE);
    }

    @Test
    void finishRideTwiceDoesNotFail() {
        UUID u = UUID.randomUUID();
        DriverProfile d = driver(u, DriverStatus.AVAILABLE);
        assertThat(service.finishRide(u).isSuccess()).isTrue();
        assertThat(d.getStatus()).isEqualTo(DriverStatus.AVAILABLE);
    }

    @Test
    void releaseFreesAStuckDriverWithoutCountingARide() {
        UUID u = UUID.randomUUID();
        DriverProfile d = driver(u, DriverStatus.ON_RIDE);
        int before = d.getTotalRides() == null ? 0 : d.getTotalRides();
        service.releaseRide(u);
        assertThat(d.getStatus()).isEqualTo(DriverStatus.AVAILABLE);
        assertThat(d.getTotalRides() == null ? 0 : d.getTotalRides()).isEqualTo(before);
    }

    @Test
    void releaseLeavesAnOnlineDriverAlone() {
        UUID u = UUID.randomUUID();
        DriverProfile d = driver(u, DriverStatus.OFFLINE);
        service.releaseRide(u);
        assertThat(d.getStatus()).isEqualTo(DriverStatus.OFFLINE);
    }
}
