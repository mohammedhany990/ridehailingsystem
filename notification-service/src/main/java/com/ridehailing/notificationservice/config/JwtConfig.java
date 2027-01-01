package com.ridehailing.notificationservice.config;

import io.jsonwebtoken.io.Decoders;
import io.jsonwebtoken.security.Keys;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;

import javax.crypto.SecretKey;
import java.security.KeyFactory;
import java.security.interfaces.RSAPublicKey;
import java.security.spec.X509EncodedKeySpec;
import java.time.Instant;

@Configuration
@RequiredArgsConstructor
@Slf4j
public class JwtConfig {

    private final StringRedisTemplate redis;

    @Value("${jwt.secret}")
    private String jwtSecret;

    @Value("${jwt.public-key:}")
    private String jwtPublicKey;

    @Bean
    public JwtDecoder jwtDecoder() throws Exception {
        if (jwtPublicKey != null && !jwtPublicKey.isBlank()) {
            RSAPublicKey publicKey = (RSAPublicKey) KeyFactory.getInstance("RSA")
                    .generatePublic(new X509EncodedKeySpec(Decoders.BASE64.decode(jwtPublicKey)));
            return revoking(NimbusJwtDecoder.withPublicKey(publicKey).build());
        }
        SecretKey key = Keys.hmacShaKeyFor(Decoders.BASE64.decode(jwtSecret));
        return revoking(NimbusJwtDecoder.withSecretKey(key).build());
    }

    /** Signature and expiry as before, then the per-user floor that a password change writes. */
    private JwtDecoder revoking(JwtDecoder delegate) {
        return token -> {
            Jwt jwt = delegate.decode(token);
            if (revokedBefore(jwt.getClaimAsString("userId"), jwt.getIssuedAt())) {
                throw new JwtException("Token was issued before the last password change");
            }
            return jwt;
        };
    }

    /**
     * The moment this user's password last changed, as auth-service records it. Every service reads
     * it here, so a token issued before a reset is refused wherever it is verified and not only at
     * the gateway. One Redis GET per verification; a Redis outage accepts the token and logs it, so
     * an outage cannot lock every user out.
     */
    private boolean revokedBefore(String userId, Instant issuedAt) {
        if (userId == null || issuedAt == null) {
            return false;
        }
        try {
            String floor = redis.opsForValue().get("auth:tokens:valid-after:" + userId);
            if (floor == null) {
                return false;
            }
            // A JWT's issue time is in whole seconds, so tokens from the change's own second pass.
            return issuedAt.toEpochMilli() + 999L < Long.parseLong(floor);
        } catch (RuntimeException unavailable) {
            log.warn("Token revocation check unavailable, accepting token: {}", unavailable.getMessage());
            return false;
        }
    }
}
