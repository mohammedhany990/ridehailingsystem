package com.ridehailing.apigateway.config;

import org.springframework.cloud.gateway.filter.ratelimit.KeyResolver;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Primary;
import org.springframework.http.HttpHeaders;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import reactor.core.publisher.Mono;

import java.net.InetSocketAddress;

@Configuration
public class RateLimiterConfig {

    @Bean
    public KeyResolver ipKeyResolver() {
        return exchange -> {

            HttpHeaders headers = exchange.getRequest().getHeaders();

            String forwardedFor = headers.getFirst("X-Forwarded-For");

            if (forwardedFor != null && !forwardedFor.isBlank()) {
                // The LAST entry, not the first: a client can put anything it likes at the front of
                // X-Forwarded-For, and the frontend proxy appends the address it actually saw to the
                // end. Reading the first entry let anyone mint a fresh bucket per login attempt.
                //
                // Trusted-proxy note: this is unforgeable only while the gateway is reachable through
                // the frontend proxy alone. docker-compose.prod.yml publishes only caddy, so that
                // holds in production; the dev compose publishes 8888, where a direct caller can send
                // a single-entry header of its own. A trusted-proxy allowlist is the follow-up if the
                // gateway is ever exposed directly.
                String[] hops = forwardedFor.split(",");
                String clientIp = hops[hops.length - 1].trim();
                if (!clientIp.isEmpty()) {
                    return Mono.just(clientIp);
                }
            }

            InetSocketAddress remoteAddress = exchange.getRequest().getRemoteAddress();

            if (remoteAddress != null && remoteAddress.getAddress() != null) {
                return Mono.just(remoteAddress.getAddress().getHostAddress());
            }

            if (remoteAddress != null && remoteAddress.getHostString() != null && !remoteAddress.getHostString().isBlank()) {
                return Mono.just(remoteAddress.getHostString());
            }

            return Mono.just("unknown");
        };
    }

    @Primary
    @Bean
    public KeyResolver userKeyResolver() {
        return exchange ->
                exchange.getPrincipal()
                        .filter(JwtAuthenticationToken.class::isInstance)
                        .cast(JwtAuthenticationToken.class)
                        .map(auth -> auth.getToken().getSubject())
                        .defaultIfEmpty("anonymous");
    }
}
