package com.ridehailing.ratingservice.exception;

public class RatingAccessForbiddenException extends RuntimeException {
    public RatingAccessForbiddenException(String message) {
        super(message);
    }
}
