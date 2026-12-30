package com.ridehailing.ratingservice.exception;

public class RatingUpstreamUnavailableException extends RuntimeException {
    public RatingUpstreamUnavailableException(String message) {
        super(message);
    }
}
