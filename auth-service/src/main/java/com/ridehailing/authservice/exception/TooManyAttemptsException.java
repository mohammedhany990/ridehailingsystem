package com.ridehailing.authservice.exception;

import com.ridehailing.contract.AuthCode;

import org.springframework.http.HttpStatus;

public class TooManyAttemptsException extends BaseException{
    public TooManyAttemptsException(String message) {
        super(message, HttpStatus.TOO_MANY_REQUESTS, AuthCode.OTP_TOO_MANY_ATTEMPTS);
    }
}
