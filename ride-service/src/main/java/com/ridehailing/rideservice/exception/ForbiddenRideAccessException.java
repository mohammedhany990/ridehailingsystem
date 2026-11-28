package com.ridehailing.rideservice.exception;

import org.springframework.http.HttpStatus;

public class ForbiddenRideAccessException extends BaseException {
    public ForbiddenRideAccessException(String message) {
        super(message, HttpStatus.FORBIDDEN);
    }
}
