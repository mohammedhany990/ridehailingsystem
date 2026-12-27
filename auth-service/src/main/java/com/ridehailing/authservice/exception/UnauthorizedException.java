package com.ridehailing.authservice.exception;

import com.ridehailing.contract.AuthCode;

import org.springframework.http.HttpStatus;

public class UnauthorizedException extends BaseException{
    public UnauthorizedException(String message) {
        super(message, HttpStatus.UNAUTHORIZED, AuthCode.UNAUTHORIZED);
    }
}
