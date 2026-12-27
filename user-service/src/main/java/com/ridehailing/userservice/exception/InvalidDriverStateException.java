package com.ridehailing.userservice.exception;

import com.ridehailing.contract.UserCode;


import org.springframework.http.HttpStatus;

public class InvalidDriverStateException extends BaseException {

    public InvalidDriverStateException(String message) {
        super(message, HttpStatus.CONFLICT, UserCode.DRIVER_STATE_INVALID);
    }
}