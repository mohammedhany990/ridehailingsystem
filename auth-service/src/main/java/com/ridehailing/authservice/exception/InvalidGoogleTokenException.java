package com.ridehailing.authservice.exception;

import com.ridehailing.contract.AuthCode;

import org.springframework.http.HttpStatus;

public class InvalidGoogleTokenException extends BaseException {
    public InvalidGoogleTokenException(String message) {
        super(message, HttpStatus.UNAUTHORIZED, AuthCode.GOOGLE_TOKEN_INVALID);
    }
}
