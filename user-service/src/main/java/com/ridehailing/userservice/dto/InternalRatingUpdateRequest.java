package com.ridehailing.userservice.dto;

import lombok.Data;

@Data
public class InternalRatingUpdateRequest {
    private Double rating;
    private Long totalRatings;
}
