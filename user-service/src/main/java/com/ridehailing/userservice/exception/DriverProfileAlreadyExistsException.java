package com.ridehailing.userservice.exception;

import com.ridehailing.contract.UserCode;

import org.springframework.http.HttpStatus;

public class DriverProfileAlreadyExistsException extends BaseException {
    public DriverProfileAlreadyExistsException(String message) {
        super(message, HttpStatus.BAD_REQUEST, UserCode.DRIVER_PROFILE_ALREADY_EXISTS);
    }
}
