package com.ridehailing.contract;

import org.slf4j.MDC;

public final class RequestId {

    public static final String HEADER = "X-Request-Id";
    public static final String KEY = "requestId";

    private RequestId() {
    }

    public static String current() {
        return MDC.get(KEY);
    }
}
