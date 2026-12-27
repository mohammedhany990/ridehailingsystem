package com.ridehailing.locationservice.config;

import com.ridehailing.contract.RequestIdFeignInterceptor;
import feign.RequestInterceptor;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class RequestIdFeignConfig {

    @Bean
    public RequestInterceptor requestIdInterceptor() {
        return new RequestIdFeignInterceptor();
    }
}
