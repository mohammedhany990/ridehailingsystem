package com.ridehailing.ratingservice.service;

import com.ridehailing.ratingservice.client.AuthClient;
import com.ridehailing.ratingservice.client.RideClient;
import com.ridehailing.ratingservice.client.UserClient;
import com.ridehailing.ratingservice.client.RideEnvelope;
import com.ridehailing.ratingservice.dto.SubmitRatingRequest;
import com.ridehailing.ratingservice.entity.PartyType;
import com.ridehailing.ratingservice.entity.Rating;
import com.ridehailing.ratingservice.exception.RatingAccessForbiddenException;
import com.ridehailing.ratingservice.exception.RatingStateConflictException;
import com.ridehailing.ratingservice.exception.RatingUpstreamUnavailableException;
import com.ridehailing.ratingservice.repository.RatingRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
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

    private static feign.FeignException refusal(int status) {
        feign.Request request = feign.Request.create(
                feign.Request.HttpMethod.GET,
                "http://ride-service/api/rides/" + UUID.randomUUID(),
                Map.of(),
                null,
                StandardCharsets.UTF_8,
                null);
        feign.Response response = feign.Response.builder()
                .status(status)
                .reason(status == 403 ? "Forbidden" : "Not Found")
                .request(request)
                .headers(Map.of())
                .build();
        return feign.FeignException.errorStatus("RideClient#getRide", response);
    }

    @Test
    void strangerCannotRateARide() {
        when(rideClient.getRide(any(), any())).thenReturn(ride("COMPLETED"));
        assertThatThrownBy(() -> service.submitRating(UUID.randomUUID(), PartyType.RIDER, request(driver), "Bearer t"))
                .isInstanceOf(RatingAccessForbiddenException.class);
        verify(repository, never()).save(any(Rating.class));
    }

    @Test
    void ratingBeforeCompletionIsRejected() {
        when(rideClient.getRide(any(), any())).thenReturn(ride("IN_PROGRESS"));
        assertThatThrownBy(() -> service.submitRating(rider, PartyType.RIDER, request(driver), "Bearer t"))
                .isInstanceOf(RatingStateConflictException.class);
        verify(repository, never()).save(any(Rating.class));
    }

    @Test
    void rateeMustBeTheOtherParticipant() {
        when(rideClient.getRide(any(), any())).thenReturn(ride("COMPLETED"));
        assertThatThrownBy(() -> service.submitRating(rider, PartyType.RIDER, request(UUID.randomUUID()), "Bearer t"))
                .isInstanceOf(RatingAccessForbiddenException.class);
        verify(repository, never()).save(any(Rating.class));
    }

    @Test
    void upstreamForbiddenBecomesAForbidden() {
        when(rideClient.getRide(any(), any())).thenThrow(refusal(403));
        assertThatThrownBy(() -> service.submitRating(rider, PartyType.RIDER, request(driver), "Bearer t"))
                .isInstanceOf(RatingAccessForbiddenException.class);
        verify(repository, never()).save(any(Rating.class));
    }

    @Test
    void upstreamNotFoundBecomesAForbidden() {
        when(rideClient.getRide(any(), any())).thenThrow(refusal(404));
        assertThatThrownBy(() -> service.submitRating(rider, PartyType.RIDER, request(driver), "Bearer t"))
                .isInstanceOf(RatingAccessForbiddenException.class);
        verify(repository, never()).save(any(Rating.class));
    }

    @Test
    void rideLookupFailureIsReportedAsUnavailableNotAsARefusal() {
        when(rideClient.getRide(any(), any())).thenThrow(new RuntimeException("down"));
        assertThatThrownBy(() -> service.submitRating(rider, PartyType.RIDER, request(driver), "Bearer t"))
                .isInstanceOf(RatingUpstreamUnavailableException.class);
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
