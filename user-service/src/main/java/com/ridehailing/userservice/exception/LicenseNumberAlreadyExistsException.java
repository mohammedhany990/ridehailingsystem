package com.ridehailing.userservice.exception;

import com.ridehailing.contract.UserCode;

import org.springframework.http.HttpStatus;

public class LicenseNumberAlreadyExistsException extends BaseException {
    public LicenseNumberAlreadyExistsException(String message) {
        super(message, HttpStatus.BAD_REQUEST, UserCode.LICENSE_NUMBER_ALREADY_EXISTS);
    }
}
