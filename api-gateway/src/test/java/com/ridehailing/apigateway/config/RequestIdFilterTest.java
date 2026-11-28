package com.ridehailing.apigateway.config;

import org.junit.jupiter.api.Test;
import org.springframework.cloud.gateway.filter.GatewayFilterChain;
import org.springframework.mock.http.server.reactive.MockServerHttpRequest;
import org.springframework.mock.web.server.MockServerWebExchange;
import reactor.core.publisher.Mono;

import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;

class RequestIdFilterTest {

    private String run(MockServerHttpRequest request, AtomicReference<String> forwarded, MockServerWebExchange[] out) {
        MockServerWebExchange exchange = MockServerWebExchange.from(request);
        GatewayFilterChain chain = e -> {
            forwarded.set(e.getRequest().getHeaders().getFirst(RequestIdFilter.HEADER));
            return Mono.empty();
        };
        new RequestIdFilter().filter(exchange, chain).block();
        out[0] = exchange;
        return exchange.getResponse().getHeaders().getFirst(RequestIdFilter.HEADER);
    }

    @Test
    void generatesAnIdAndEchoesItWhenMissing() {
        AtomicReference<String> forwarded = new AtomicReference<>();
        String echoed = run(MockServerHttpRequest.get("/api/x").build(), forwarded, new MockServerWebExchange[1]);
        assertThat(echoed).isNotBlank().isEqualTo(forwarded.get());
    }

    @Test
    void keepsAWellFormedIncomingId() {
        AtomicReference<String> forwarded = new AtomicReference<>();
        String echoed = run(MockServerHttpRequest.get("/api/x").header(RequestIdFilter.HEADER, "abc-12345678").build(),
                forwarded, new MockServerWebExchange[1]);
        assertThat(echoed).isEqualTo("abc-12345678");
        assertThat(forwarded.get()).isEqualTo("abc-12345678");
    }

    @Test
    void replacesAMalformedIncomingId() {
        AtomicReference<String> forwarded = new AtomicReference<>();
        String echoed = run(MockServerHttpRequest.get("/api/x").header(RequestIdFilter.HEADER, "bad value\nx").build(),
                forwarded, new MockServerWebExchange[1]);
        assertThat(echoed).isNotEqualTo("bad value\nx").hasSize(36);
    }
}
