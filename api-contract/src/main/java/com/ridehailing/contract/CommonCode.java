package com.ridehailing.contract;

public enum CommonCode implements ApiCode {

    VALIDATION_FAILED("VALIDATION_FAILED"),
    REQUEST_REJECTED("REQUEST_REJECTED"),
    SERVICE_UNAVAILABLE("SERVICE_UNAVAILABLE"),
    SERVER_ERROR("SERVER_ERROR");

    private final String value;

    CommonCode(String value) {
        this.value = value;
    }

    @Override
    public String value() {
        return value;
    }
}
