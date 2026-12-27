package com.ridehailing.ratingservice.client;

import lombok.Builder;
import lombok.Data;

@Data
@Builder
public class RatingUpdateRequest {
    private Double rating;
    private Long totalRatings;
}
