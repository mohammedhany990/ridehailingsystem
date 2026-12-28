package com.ridehailing.rideservice.client.dto;

import lombok.*;

import java.util.UUID;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
public class InternalUserDto {
    private UUID   id;
    private String email;
    private String name;
    private String language;
    private Double rating;
}
