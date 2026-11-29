package com.ridehailing.mapservice.service;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.ResponseStatus;

/** Every geocoding provider failed (as opposed to "no places match"). */
@ResponseStatus(HttpStatus.SERVICE_UNAVAILABLE)
public class PlaceSearchUnavailableException extends RuntimeException {
    public PlaceSearchUnavailableException(String message, Throwable cause) {
        super(message, cause);
    }
}
