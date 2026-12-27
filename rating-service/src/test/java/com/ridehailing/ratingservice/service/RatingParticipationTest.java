package com.ridehailing.ratingservice.service;

import com.ridehailing.ratingservice.client.AuthClient;
import com.ridehailing.ratingservice.client.RideClient;
import com.ridehailing.ratingservice.client.UserClient;
import com.ridehailing.ratingservice.client.RideEnvelope;
import com.ridehailing.ratingservice.dto.SubmitRatingRequest;
import com.ridehailing.ratingservice.entity.PartyType;
import com.ridehailing.ratingservice.entity.Rating;
import com.ridehailing.ratingservice.repository.RatingRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class RatingParticipationTest {

    private RatingRepository repository;
    private RideClient rideClient;
    private RatingService service;
    private UUID rideId;
    private UUID rider;
    private UUID driver;

    @BeforeEach
    void setUp() {
        repository = mock(RatingRepository.class);
        rideClient = mock(RideClient.class);
        service = new RatingService(repository, rideClient, mock(AuthClient.class), mock(UserClient.class));
        rideId = UUID.randomUUID();
        rider = UUID.randomUUID();
        driver = UUID.randomUUID();
    }

    private RideEnvelope ride(String status) {
        RideEnvelope.RideView view = new RideEnvelope.RideView();
        view.setId(rideId);
        view.setRiderId(rider);
        view.setDriverId(driver);
        view.setStatus(status);
        RideEnvelope envelope = new RideEnvelope();
        envelope.setSuccess(true);
        envelope.setData(view);
        return envelope;
    }

    private SubmitRatingRequest request(UUID ratee) {
        SubmitRatingRequest r = new SubmitRatingRequest();
        r.setRideId(rideId);
        r.setRateeId(ratee);
        r.setRateeType(PartyType.DRIVER);
        r.setRating(5);
        return r;
    }

    @Test
    void strangerCannotRateARide() {
        when(rideClient.getRide(any(), any())).thenReturn(ride("COMPLETED"));
        var result = service.submitRating(UUID.randomUUID(), PartyType.RIDER, request(driver), "Bearer t");
        assertThat(result.isSuccess()).isFalse();
        verify(repository, never()).save(any(Rating.class));
    }

    @Test
    void ratingBeforeCompletionIsRejected() {
        when(rideClient.getRide(any(), any())).thenReturn(ride("IN_PROGRESS"));
        var result = service.submitRating(rider, PartyType.RIDER, request(driver), "Bearer t");
        assertThat(result.isSuccess()).isFalse();
        verify(repository, never()).save(any(Rating.class));
    }

    @Test
    void rateeMustBeTheOtherParticipant() {
        when(rideClient.getRide(any(), any())).thenReturn(ride("COMPLETED"));
        var result = service.submitRating(rider, PartyType.RIDER, request(UUID.randomUUID()), "Bearer t");
        assertThat(result.isSuccess()).isFalse();
        verify(repository, never()).save(any(Rating.class));
    }

    @Test
    void rideLookupFailureRejectsInsteadOfAccepting() {
        when(rideClient.getRide(any(), any())).thenThrow(new RuntimeException("down"));
        var result = service.submitRating(rider, PartyType.RIDER, request(driver), "Bearer t");
        assertThat(result.isSuccess()).isFalse();
        verify(repository, never()).save(any(Rating.class));
    }

    @Test
    void riderCanRateTheDriverOfACompletedRide() {
        when(rideClient.getRide(any(), any())).thenReturn(ride("COMPLETED"));
        when(repository.save(any(Rating.class))).thenAnswer(i -> {
            Rating r = i.getArgument(0);
            r.setId(UUID.randomUUID());
            return r;
        });
        var result = service.submitRating(rider, PartyType.RIDER, request(driver), "Bearer t");
        assertThat(result.isSuccess()).isTrue();
    }
}
