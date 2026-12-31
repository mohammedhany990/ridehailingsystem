package com.ridehailing.apigateway.security;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.redis.core.ReactiveStringRedisTemplate;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;

import java.time.Instant;

/**
 * Reads the per-user moment their password last changed. auth-service writes it; the gateway reads
 * it on every token it verifies, so a reset ends every older session before it reaches a service.
 */
@Component
@RequiredArgsConstructor
@Slf4j
public class TokenRevocationChecker {

    private static final String KEY_PREFIX = "auth:tokens:valid-after:";

    /** A JWT's issue time is in whole seconds; tokens from the change's own second are accepted. */
    private static final long SAME_SECOND_GRACE_MS = 999L;

    private final ReactiveStringRedisTemplate redisTemplate;

    public Mono<Boolean> isRevoked(String userId, Instant issuedAt) {
        if (userId == null || issuedAt == null) {
            return Mono.just(false);
        }
        return redisTemplate.opsForValue().get(KEY_PREFIX + userId)
                .map(floor -> issuedAt.toEpochMilli() + SAME_SECOND_GRACE_MS < Long.parseLong(floor))
                .defaultIfEmpty(false)
                .onErrorResume(unavailable -> {
                    log.warn("Token revocation check unavailable, accepting token: {}", unavailable.getMessage());
                    return Mono.just(false);
                });
    }
}
