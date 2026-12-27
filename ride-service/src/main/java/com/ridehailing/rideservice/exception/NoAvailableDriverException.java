package com.ridehailing.rideservice.exception;

import com.ridehailing.contract.RideCode;

import org.springframework.http.HttpStatus;

public class NoAvailableDriverException extends BaseException {
    public NoAvailableDriverException(String message) {
        super(message, HttpStatus.SERVICE_UNAVAILABLE, RideCode.NO_DRIVER_AVAILABLE);
    }
}
