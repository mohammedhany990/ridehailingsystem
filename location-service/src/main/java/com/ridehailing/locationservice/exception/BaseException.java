package com.ridehailing.locationservice.exception;

import com.ridehailing.contract.ApiCode;
import org.springframework.http.HttpStatus;

public abstract class BaseException extends RuntimeException {
    private final HttpStatus status;
    private final ApiCode code;

    protected BaseException(String message, HttpStatus status, ApiCode code) {
        super(message);
        this.status = status;
        this.code = code;
    }

    public HttpStatus getStatus() {
        return status;
    }

    public ApiCode getCode() {
        return code;
    }
}
