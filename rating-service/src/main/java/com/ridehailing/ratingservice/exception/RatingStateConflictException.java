package com.ridehailing.ratingservice.exception;

public class RatingStateConflictException extends RuntimeException {
    public RatingStateConflictException(String message) {
        super(message);
    }
}
