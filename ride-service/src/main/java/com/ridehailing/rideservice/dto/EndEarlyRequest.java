package com.ridehailing.rideservice.dto;

import lombok.*;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class EndEarlyRequest {

    private String reason;
}
