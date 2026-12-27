package com.ridehailing.userservice.exception;

import com.ridehailing.contract.UserCode;

import org.springframework.http.HttpStatus;

public class DriverProfileNotFoundException extends BaseException{
    public DriverProfileNotFoundException(String message) {
        super(message, HttpStatus.NOT_FOUND, UserCode.DRIVER_PROFILE_NOT_FOUND);
    }
}
