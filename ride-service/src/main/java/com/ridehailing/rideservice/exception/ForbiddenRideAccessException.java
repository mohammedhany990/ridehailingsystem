package com.ridehailing.rideservice.exception;

import com.ridehailing.contract.RideCode;

import org.springframework.http.HttpStatus;

public class ForbiddenRideAccessException extends BaseException {
    public ForbiddenRideAccessException(String message) {
        super(message, HttpStatus.FORBIDDEN, RideCode.RIDE_ACCESS_FORBIDDEN);
    }
}
