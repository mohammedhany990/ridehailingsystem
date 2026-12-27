package com.ridehailing.userservice.exception;

import com.ridehailing.contract.UserCode;

import org.springframework.http.HttpStatus;

public class PlateNumberAlreadyExistsException extends BaseException{
    public PlateNumberAlreadyExistsException(String message) {
            super(message, HttpStatus.BAD_REQUEST, UserCode.PLATE_NUMBER_ALREADY_EXISTS);
    }
}
