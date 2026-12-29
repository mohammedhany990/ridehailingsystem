package com.ridehailing.rideservice.client.dto;

import lombok.*;

import java.util.UUID;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
public class UserCardDto {
    private UUID id;
    private String name;
    private String phone;
    private boolean hasAvatar;
}
