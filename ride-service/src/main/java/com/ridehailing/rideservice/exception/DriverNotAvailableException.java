package com.ridehailing.rideservice.exception;

import com.ridehailing.contract.RideCode;

import org.springframework.http.HttpStatus;

public class DriverNotAvailableException extends BaseException {
    public DriverNotAvailableException(String message) {
        super(message, HttpStatus.CONFLICT, RideCode.DRIVER_NOT_AVAILABLE);
    }
}
