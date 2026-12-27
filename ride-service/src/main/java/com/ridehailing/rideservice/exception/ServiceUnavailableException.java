package com.ridehailing.rideservice.exception;

import com.ridehailing.contract.RideCode;

import org.springframework.http.HttpStatus;

public class ServiceUnavailableException extends BaseException {
    public ServiceUnavailableException(String message) {
        super(message, HttpStatus.SERVICE_UNAVAILABLE, RideCode.SERVICE_UNAVAILABLE);
    }

}
