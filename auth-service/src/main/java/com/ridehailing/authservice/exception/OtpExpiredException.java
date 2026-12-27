package com.ridehailing.authservice.exception;

import com.ridehailing.contract.AuthCode;

import org.springframework.http.HttpStatus;

public class OtpExpiredException extends BaseException{

    public OtpExpiredException(String message) {
        super(message, HttpStatus.BAD_GATEWAY, AuthCode.OTP_EXPIRED);
    }
}
