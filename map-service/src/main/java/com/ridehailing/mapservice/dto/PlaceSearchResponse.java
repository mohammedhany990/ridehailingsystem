package com.ridehailing.mapservice.dto;

import lombok.*;

import java.util.List;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class PlaceSearchResponse {
    private List<PlaceResult> results;
}
