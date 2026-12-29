package com.ridehailing.rideservice.exception;

import com.ridehailing.contract.RideCode;
import org.springframework.http.HttpStatus;

public class RideCancellationNotAllowedException extends BaseException {
    public RideCancellationNotAllowedException(String message) {
        super(message, HttpStatus.CONFLICT, RideCode.RIDE_CANCEL_NOT_ALLOWED);
    }
}
