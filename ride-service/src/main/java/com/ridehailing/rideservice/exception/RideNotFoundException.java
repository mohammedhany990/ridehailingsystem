package com.ridehailing.rideservice.exception;

import com.ridehailing.contract.RideCode;

import org.springframework.http.HttpStatus;

public class RideNotFoundException extends BaseException {
    public RideNotFoundException(String message) {
        super(message, HttpStatus.NOT_FOUND, RideCode.RIDE_NOT_FOUND);
    }
}