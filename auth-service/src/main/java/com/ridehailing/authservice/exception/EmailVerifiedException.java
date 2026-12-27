package com.ridehailing.authservice.exception;

import com.ridehailing.contract.AuthCode;

import org.springframework.http.HttpStatus;

public class EmailVerifiedException extends BaseException{
    public EmailVerifiedException(String message) {
        super(message, HttpStatus.BAD_REQUEST, AuthCode.EMAIL_ALREADY_VERIFIED);
    }
}
