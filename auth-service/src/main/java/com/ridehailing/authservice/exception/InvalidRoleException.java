package com.ridehailing.authservice.exception;

import com.ridehailing.contract.AuthCode;

import org.springframework.http.HttpStatus;

public class InvalidRoleException extends BaseException {
    public InvalidRoleException(String message) {
        super(message, HttpStatus.BAD_REQUEST, AuthCode.ROLE_INVALID);
    }
}
