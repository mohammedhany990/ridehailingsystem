package com.ridehailing.authservice.exception;

import com.ridehailing.contract.AuthCode;


import org.springframework.http.HttpStatus;

public class EmailSendingException extends BaseException {
    public EmailSendingException(String message) {
        super(message, HttpStatus.INTERNAL_SERVER_ERROR, AuthCode.EMAIL_SEND_FAILED);
    }
}