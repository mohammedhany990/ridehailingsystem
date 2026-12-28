package com.ridehailing.rideservice.service;

import com.ridehailing.rideservice.client.AuthServiceClient;
import com.ridehailing.rideservice.client.dto.InternalUserDto;
import com.ridehailing.rideservice.client.dto.UserApiResponse;
import com.ridehailing.rideservice.dto.RideResponse;
import com.ridehailing.rideservice.entity.Ride;
import com.ridehailing.rideservice.entity.RideStatus;
import com.ridehailing.rideservice.repository.RideRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class RideOfferDetailsServiceTest {

    @Mock AuthServiceClient authServiceClient;
    @Mock RideRepository rideRepository;

    @InjectMocks
    RideOfferDetailsService service;

    private UUID riderId;
    private Ride ride;

    @BeforeEach
    void setUp() {
        riderId = UUID.randomUUID();
        ride = Ride.builder()
                .id(UUID.randomUUID())
                .riderId(riderId)
                .status(RideStatus.REQUESTED)
                .requestedAt(Instant.parse("2026-12-29T09:00:00Z"))
                .pickupLat(30.1)
                .pickupLng(31.1)
                .dropoffLat(30.5)
                .dropoffLng(31.5)
                .build();
        ReflectionTestUtils.setField(service, "offerLifetimeMinutes", 5L);
        ReflectionTestUtils.setField(service, "internalToken", "internal-test-token");
    }

    @Test
    void fillsTheOfferWithWhenItExpiresTheRiderAndTheirTrips() {
        when(rideRepository.countByRiderIdAndStatus(riderId, RideStatus.COMPLETED)).thenReturn(37L);
        InternalUserDto user = new InternalUserDto(riderId, "rider@test.test", "Mona Adel", "ar", 4.8);
        UserApiResponse<InternalUserDto> response = new UserApiResponse<>();
        response.setSuccess(true);
        response.setData(user);
        when(authServiceClient.getUser("internal-test-token", riderId)).thenReturn(response);

        RideResponse out = service.withOfferDetails(ride, new RideResponse());

        assertThat(out.getOfferExpiresAt()).isEqualTo(Instant.parse("2026-12-29T09:05:00Z"));
        assertThat(out.getRiderName()).isEqualTo("Mona Adel");
        assertThat(out.getRiderRating()).isEqualTo(4.8);
        assertThat(out.getRiderTrips()).isEqualTo(37L);
    }

    @Test
    void offerExpiryFollowsTheSameTimeoutThatExpiresTheRide() {
        ReflectionTestUtils.setField(service, "offerLifetimeMinutes", 2L);
        when(rideRepository.countByRiderIdAndStatus(any(), eq(RideStatus.COMPLETED))).thenReturn(0L);
        when(authServiceClient.getUser(any(), any())).thenReturn(null);

        RideResponse out = service.withOfferDetails(ride, new RideResponse());

        assertThat(out.getOfferExpiresAt()).isEqualTo(ride.getRequestedAt().plus(2, ChronoUnit.MINUTES));
    }

    @Test
    void anAuthServiceFailureLeavesTheRiderFieldsEmptyInsteadOfFailingTheOffer() {
        when(rideRepository.countByRiderIdAndStatus(riderId, RideStatus.COMPLETED)).thenReturn(3L);
        when(authServiceClient.getUser(any(), any())).thenThrow(new IllegalStateException("auth-service down"));

        RideResponse out = service.withOfferDetails(ride, new RideResponse());

        assertThat(out.getRiderName()).isNull();
        assertThat(out.getRiderRating()).isNull();
        assertThat(out.getRiderTrips()).isEqualTo(3L);
        assertThat(out.getOfferExpiresAt()).isNotNull();
    }

    @Test
    void withoutAnInternalTokenTheRiderLookupIsSkipped() {
        ReflectionTestUtils.setField(service, "internalToken", "");
        when(rideRepository.countByRiderIdAndStatus(riderId, RideStatus.COMPLETED)).thenReturn(1L);

        RideResponse out = service.withOfferDetails(ride, new RideResponse());

        assertThat(out.getRiderName()).isNull();
        assertThat(out.getRiderTrips()).isEqualTo(1L);
        verify(authServiceClient, never()).getUser(any(), any());
    }
}
