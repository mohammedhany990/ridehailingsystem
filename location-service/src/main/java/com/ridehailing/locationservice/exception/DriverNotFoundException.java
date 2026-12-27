package com.ridehailing.locationservice.exception;

import com.ridehailing.contract.LocationCode;

import org.springframework.http.HttpStatus;

public class DriverNotFoundException extends BaseException {

    public DriverNotFoundException(String message) {
        super(message, HttpStatus.NOT_FOUND, LocationCode.DRIVER_NOT_FOUND);
    }
}
