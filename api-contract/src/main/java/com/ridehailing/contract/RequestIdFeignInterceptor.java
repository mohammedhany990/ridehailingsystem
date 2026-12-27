package com.ridehailing.contract;

import feign.RequestInterceptor;

public class RequestIdFeignInterceptor implements RequestInterceptor {

    @Override
    public void apply(feign.RequestTemplate template) {
        String id = RequestId.current();
        if (id == null || id.isBlank()) {
            return;
        }
        if (!template.headers().containsKey(RequestId.HEADER)) {
            template.header(RequestId.HEADER, id);
        }
    }
}
