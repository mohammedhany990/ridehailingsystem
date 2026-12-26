package com.ridehailing.apigateway.config;

import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.mock.http.server.reactive.MockServerHttpRequest;
import org.springframework.mock.web.server.MockServerWebExchange;
import org.springframework.security.oauth2.jwt.ReactiveJwtDecoder;
import org.springframework.security.web.server.SecurityWebFilterChain;
import org.springframework.security.web.server.WebFilterChainProxy;
import reactor.core.publisher.Mono;

import static org.assertj.core.api.Assertions.assertThat;

class PublicPathChainTest {

    private SecurityWebFilterChain chain() {
        AnnotationConfigApplicationContext ctx = new AnnotationConfigApplicationContext();
        ctx.registerBean(ReactiveJwtDecoder.class, () -> token -> Mono.error(new RuntimeException("no decoder in test")));
        ctx.register(SecurityConfig.class);
        ctx.refresh();
        return ctx.getBean(SecurityWebFilterChain.class);
    }

    private HttpStatus statusFor(SecurityWebFilterChain chain, MockServerHttpRequest.BaseBuilder<?> request) {
        MockServerWebExchange exchange = MockServerWebExchange.from(request);
        new WebFilterChainProxy(chain).filter(exchange, e -> Mono.empty()).block();
        return (HttpStatus) exchange.getResponse().getStatusCode();
    }

    @Test
    void stripeWebhookIsPublic() {
        HttpStatus status = statusFor(chain(),
                MockServerHttpRequest.post("/api/payments/webhook").contentType(MediaType.APPLICATION_JSON));
        assertThat(status).isNotIn(HttpStatus.UNAUTHORIZED, HttpStatus.FORBIDDEN);
    }

    @Test
    void googleLoginIsPublic() {
        HttpStatus status = statusFor(chain(),
                MockServerHttpRequest.post("/api/auth/google").contentType(MediaType.APPLICATION_JSON));
        assertThat(status).isNotIn(HttpStatus.UNAUTHORIZED, HttpStatus.FORBIDDEN);
    }

    @Test
    void tokenRefreshIsPublic() {
        HttpStatus status = statusFor(chain(),
                MockServerHttpRequest.post("/api/auth/refresh").contentType(MediaType.APPLICATION_JSON));
        assertThat(status).isNotIn(HttpStatus.UNAUTHORIZED, HttpStatus.FORBIDDEN);
    }

    @Test
    void protectedPathRequiresAuth() {
        HttpStatus status = statusFor(chain(),
                MockServerHttpRequest.get("/api/payments/me"));
        assertThat(status).isEqualTo(HttpStatus.UNAUTHORIZED);
    }
}
