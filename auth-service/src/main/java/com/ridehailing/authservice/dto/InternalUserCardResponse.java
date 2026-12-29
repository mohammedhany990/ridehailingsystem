package com.ridehailing.authservice.dto;

import com.ridehailing.authservice.entity.User;

import java.util.UUID;

public record InternalUserCardResponse(UUID id, String name, String phone, boolean hasAvatar) {
    public static InternalUserCardResponse from(User user) {
        return new InternalUserCardResponse(
                user.getId(),
                user.getName(),
                user.getPhone(),
                user.getAvatarFilename() != null && !user.getAvatarFilename().isBlank());
    }
}
