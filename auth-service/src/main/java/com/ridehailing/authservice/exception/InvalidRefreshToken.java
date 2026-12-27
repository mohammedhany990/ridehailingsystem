package com.ridehailing.authservice.exception;

import com.ridehailing.contract.AuthCode;

import org.springframework.http.HttpStatus;

public class InvalidRefreshToken  extends BaseException {
    public InvalidRefreshToken(String message) {
        super(message, HttpStatus.BAD_REQUEST, AuthCode.REFRESH_TOKEN_INVALID);
    }
}
