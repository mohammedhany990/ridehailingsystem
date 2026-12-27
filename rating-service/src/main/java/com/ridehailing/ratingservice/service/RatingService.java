package com.ridehailing.ratingservice.service;

import com.ridehailing.contract.ApiResponse;
import com.ridehailing.contract.RatingCode;

import com.ridehailing.ratingservice.client.AuthClient;
import com.ridehailing.ratingservice.client.RatingUpdateRequest;
import com.ridehailing.ratingservice.client.RideClient;
import com.ridehailing.ratingservice.client.RideEnvelope;
import com.ridehailing.ratingservice.client.UserClient;
import com.ridehailing.ratingservice.dto.*;
import com.ridehailing.ratingservice.entity.PartyType;
import com.ridehailing.ratingservice.entity.Rating;
import com.ridehailing.ratingservice.repository.RatingRepository;
import jakarta.transaction.Transactional;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.*;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
@Transactional
public class RatingService {

    private final RatingRepository ratingRepository;
    private final RideClient rideClient;
    private final AuthClient authClient;
    private final UserClient userClient;

    @org.springframework.beans.factory.annotation.Value("${app.internal-token:}")
    private String internalToken;

    @Transactional(Transactional.TxType.NOT_SUPPORTED)
    public ApiResponse<RatingResponse> submitRating(UUID raterId, PartyType raterType,
                                                    SubmitRatingRequest request,
                                                    String authorization) {

        if (raterId.equals(request.getRateeId())) {
            return ApiResponse.failure(RatingCode.SELF_RATING_NOT_ALLOWED, "You cannot rate yourself");
        }

        String participationError = verifyParticipation(raterId, request, authorization);
        if (participationError != null) {
            return ApiResponse.failure(RatingCode.NOT_A_PARTICIPANT, participationError);
        }

        if (ratingRepository.existsByRideIdAndRaterId(request.getRideId(), raterId)) {
            return ApiResponse.failure(RatingCode.ALREADY_RATED, "You already rated this ride");
        }

        Rating rating = Rating.builder()
                .rideId(request.getRideId())
                .raterId(raterId)
                .rateeId(request.getRateeId())
                .raterType(raterType)
                .rateeType(request.getRateeType())
                .score(request.getRating())
                .comment(request.getComment())
                .build();

        Rating saved;
        try {
            saved = ratingRepository.save(rating);
        } catch (org.springframework.dao.DataIntegrityViolationException e) {
            return ApiResponse.failure(RatingCode.ALREADY_RATED, "You already rated this ride");
        }

        log.info("Rating created: rideId={}, raterId={}, rateeId={}, score={}",
                saved.getRideId(),
                saved.getRaterId(),
                saved.getRateeId(),
                saved.getScore());

        publishAggregate(saved.getRateeId(), saved.getRateeType());

        return ApiResponse.success(RatingCode.RATING_SUBMITTED, "Rating submitted successfully", toResponse(saved));
    }

    private void publishAggregate(UUID rateeId, PartyType rateeType) {

        if (internalToken == null || internalToken.isBlank()) {
            log.warn("Internal token not configured; rating aggregate not pushed for {}", rateeId);
            return;
        }

        RatingSummaryResponse summary = getSummary(rateeId, rateeType);

        RatingUpdateRequest update = RatingUpdateRequest.builder()
                .rating(summary.getAverageScore())
                .totalRatings(summary.getTotalRatings())
                .build();

        try {
            authClient.updateRating(rateeId, update, internalToken);
        } catch (RuntimeException e) {
            log.warn("Rating aggregate not pushed to auth-service for {}: {}", rateeId, e.getMessage());
        }

        if (rateeType != PartyType.DRIVER) {
            return;
        }

        try {
            userClient.updateRating(rateeId, update, internalToken);
        } catch (RuntimeException e) {
            log.warn("Rating aggregate not pushed to user-service for {}: {}", rateeId, e.getMessage());
        }
    }

    private String verifyParticipation(UUID raterId, SubmitRatingRequest request, String authorization) {
        RideEnvelope envelope;
        try {
            envelope = rideClient.getRide(request.getRideId(), authorization);
        } catch (feign.FeignException.NotFound | feign.FeignException.Forbidden e) {
            return "You did not take part in this ride";
        } catch (RuntimeException e) {
            log.warn("Ride lookup failed for rideId={}: {}", request.getRideId(), e.getMessage());
            return "Ride could not be verified right now, try again shortly";
        }

        RideEnvelope.RideView ride = envelope == null ? null : envelope.getData();
        if (ride == null) {
            return "You did not take part in this ride";
        }
        if (!"COMPLETED".equals(ride.getStatus())) {
            return "Only completed rides can be rated";
        }

        UUID counterpart;
        if (raterId.equals(ride.getRiderId())) {
            counterpart = ride.getDriverId();
        } else if (raterId.equals(ride.getDriverId())) {
            counterpart = ride.getRiderId();
        } else {
            return "You did not take part in this ride";
        }
        if (counterpart == null || !counterpart.equals(request.getRateeId())) {
            return "You can only rate the other participant of this ride";
        }
        return null;
    }

    public Page<RatingResponse> getRatingsForUser(UUID rateeId, int page, int size) {
        return ratingRepository.findByRateeId(
                rateeId,
                PageRequest.of(page, size, Sort.by(Sort.Direction.DESC, "createdAt"))
        ).map(this::toResponse);
    }

    public List<RatingResponse> getRatingsForRide(UUID rideId) {
        return ratingRepository.findByRideId(rideId)
                .stream()
                .map(this::toResponse)
                .toList();
    }

    public RatingSummaryResponse getSummary(UUID rateeId, PartyType rateeType) {

        double avg = ratingRepository
                .findAverageScoreByRateeId(rateeId, rateeType)
                .orElse(0.0);

        long count = ratingRepository.countByRateeId(rateeId, rateeType);

        return RatingSummaryResponse.builder()
                .averageScore(Math.round(avg * 10.0) / 10.0)
                .totalRatings(count)
                .build();
    }

    private RatingResponse toResponse(Rating r) {
        return RatingResponse.builder()
                .id(r.getId())
                .rideId(r.getRideId())
                .raterId(r.getRaterId())
                .rateeId(r.getRateeId())
                .raterType(r.getRaterType().name())
                .rateeType(r.getRateeType().name())
                .score(r.getScore())
                .comment(r.getComment())
                .createdAt(r.getCreatedAt())
                .build();
    }
}