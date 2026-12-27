package com.ridehailing.authservice.exception;

import com.ridehailing.contract.AuthCode;

import org.springframework.http.HttpStatus;

public class InvalidOtpException extends BaseException{
    public InvalidOtpException(String message) {
        super(message, HttpStatus.BAD_REQUEST, AuthCode.OTP_INVALID);
    }
}
