package com.ridehailing.rideservice.exception;

import com.ridehailing.contract.RideCode;

import org.springframework.http.HttpStatus;

public class InvalidRideStateException extends BaseException{
    public InvalidRideStateException(String message) {
        super(message, HttpStatus.BAD_REQUEST, RideCode.RIDE_STATE_INVALID);
    }
}
