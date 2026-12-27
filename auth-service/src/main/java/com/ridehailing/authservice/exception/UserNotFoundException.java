package com.ridehailing.authservice.exception;

import com.ridehailing.contract.AuthCode;

import org.springframework.http.HttpStatus;

public class UserNotFoundException extends BaseException{
    public UserNotFoundException(String message) {
        super(message, HttpStatus.NOT_FOUND, AuthCode.USER_NOT_FOUND);
    }
}
