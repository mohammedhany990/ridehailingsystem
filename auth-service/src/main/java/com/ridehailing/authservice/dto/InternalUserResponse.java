package com.ridehailing.authservice.dto;

import com.ridehailing.authservice.entity.User;

import java.util.UUID;

public record InternalUserResponse(UUID id, String email, String name, String language, Double rating) {
    public static InternalUserResponse from(User user) {
        return new InternalUserResponse(
                user.getId(), user.getEmail(), user.getName(), user.getLanguage(), user.getRating());
    }
}
