package com.ridehailing.apigateway.config;

import org.junit.jupiter.api.Test;
import org.springframework.cloud.gateway.filter.ratelimit.KeyResolver;

import org.springframework.mock.http.server.reactive.MockServerHttpRequest;
import org.springframework.mock.web.server.MockServerWebExchange;

import java.net.InetSocketAddress;

import static org.assertj.core.api.Assertions.assertThat;

class RateLimiterConfigTest {

    private final KeyResolver resolver = new RateLimiterConfig().ipKeyResolver();

    @Test
    void prefersFirstForwardedForIp() {
        MockServerHttpRequest request = MockServerHttpRequest.post("/api/auth/register")
                .header("X-Forwarded-For", "203.0.113.7, 10.0.0.2")
                .remoteAddress(new InetSocketAddress("10.0.0.2", 8080))
                .build();

        String key = resolver.resolve(MockServerWebExchange.from(request)).block();

        assertThat(key).isEqualTo("203.0.113.7");
    }

    @Test
    void usesResolvedRemoteAddressWhenNoForwardedHeader() {
        MockServerHttpRequest request = MockServerHttpRequest.post("/api/auth/register")
                .remoteAddress(new InetSocketAddress("192.168.1.5", 9090))
                .build();

        String key = resolver.resolve(MockServerWebExchange.from(request)).block();

        assertThat(key).isEqualTo("192.168.1.5");
    }

    @Test
    void survivesUnresolvedRemoteAddressBehindProxy() {
        MockServerHttpRequest request = MockServerHttpRequest.post("/api/auth/register")
                .remoteAddress(InetSocketAddress.createUnresolved("172.18.0.4", 443))
                .build();

        String key = resolver.resolve(MockServerWebExchange.from(request)).block();

        assertThat(key).isEqualTo("172.18.0.4");
    }

    @Test
    void fallsBackToUnknownWhenNothingAvailable() {
        MockServerHttpRequest request = MockServerHttpRequest.post("/api/auth/register").build();

        String key = resolver.resolve(MockServerWebExchange.from(request)).block();

        assertThat(key).isEqualTo("unknown");
    }
}
