package com.ridehailing.userservice.exception;

import com.ridehailing.contract.UserCode;
import org.springframework.http.HttpStatus;

public class DriverRoleRequiredException extends BaseException {
    public DriverRoleRequiredException(String message) {
        super(message, HttpStatus.FORBIDDEN, UserCode.DRIVER_ROLE_REQUIRED);
    }
}
