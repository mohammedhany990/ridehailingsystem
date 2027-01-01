package com.ridehailing.authservice.security.jwt;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;

import java.time.Instant;

/**
 * One key per user records the moment their password last changed. Every token issued before that
 * moment is refused, on every device and tab, without touching the database: the verifier only does
 * a single Redis GET, which is cheap enough to run on every request.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class TokenRevocationService {

    private static final String KEY_PREFIX = "auth:tokens:valid-after:";

    /**
     * A JWT carries its issue time in whole seconds, so a token minted in the same second as the
     * change cannot be told apart from one minted a moment before it. Anything minted in that second
     * is accepted; everything older is refused. This is what lets the session that performed the
     * change carry on with the tokens the response returns.
     */
    private static final long SAME_SECOND_GRACE_MS = 999L;

    private final StringRedisTemplate redisTemplate;

    public void revokeAllBefore(String userId, Instant moment) {
        if (userId == null || moment == null) {
            return;
        }
        redisTemplate.opsForValue().set(KEY_PREFIX + userId, Long.toString(moment.toEpochMilli()));
    }

    public boolean isRevoked(String userId, Instant issuedAt) {
        if (userId == null || issuedAt == null) {
            return false;
        }
        try {
            String floor = redisTemplate.opsForValue().get(KEY_PREFIX + userId);
            if (floor == null) {
                return false;
            }
            return issuedAt.toEpochMilli() + SAME_SECOND_GRACE_MS < Long.parseLong(floor);
        } catch (RuntimeException unavailable) {
            // A Redis outage must not lock every user out; it is logged so it is visible.
            log.warn("Token revocation check unavailable, accepting token: {}", unavailable.getMessage());
            return false;
        }
    }
}
