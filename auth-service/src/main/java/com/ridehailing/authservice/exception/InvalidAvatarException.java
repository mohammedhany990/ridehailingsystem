package com.ridehailing.authservice.exception;

import com.ridehailing.contract.AuthCode;

import org.springframework.http.HttpStatus;

public class InvalidAvatarException extends BaseException {
    public InvalidAvatarException(String message) {
        super(message, HttpStatus.BAD_REQUEST, AuthCode.AVATAR_INVALID);
    }
}
