package com.ridehailing.mapservice.dto;

import lombok.*;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class PlaceResult {
    private String name;
    private String displayName;
    private double lat;
    private double lng;
}
