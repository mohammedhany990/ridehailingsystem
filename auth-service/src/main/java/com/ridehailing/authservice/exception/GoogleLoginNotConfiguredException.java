package com.ridehailing.authservice.exception;

import com.ridehailing.contract.AuthCode;

import org.springframework.http.HttpStatus;

public class GoogleLoginNotConfiguredException extends BaseException {
    public GoogleLoginNotConfiguredException(String message) {
        super(message, HttpStatus.SERVICE_UNAVAILABLE, AuthCode.GOOGLE_LOGIN_UNAVAILABLE);
    }
}
