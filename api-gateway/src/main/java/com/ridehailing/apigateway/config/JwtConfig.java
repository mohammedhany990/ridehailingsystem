package com.ridehailing.apigateway.config;

import com.ridehailing.apigateway.security.TokenRevocationChecker;
import io.jsonwebtoken.io.Decoders;
import io.jsonwebtoken.security.Keys;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.oauth2.jwt.BadJwtException;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.ReactiveJwtDecoder;
import org.springframework.security.oauth2.jwt.NimbusReactiveJwtDecoder;
import reactor.core.publisher.Mono;

import javax.crypto.SecretKey;
import java.security.KeyFactory;
import java.security.interfaces.RSAPublicKey;
import java.security.spec.X509EncodedKeySpec;

@Configuration
public class JwtConfig {

    @Value("${jwt.secret}")
    private String jwtSecret;

    @Value("${jwt.public-key:}")
    private String jwtPublicKey;

    @Bean
    public ReactiveJwtDecoder reactiveJwtDecoder(TokenRevocationChecker revocationChecker) throws Exception {
        return new RevokingJwtDecoder(createDecoder(), revocationChecker);
    }

    /**
     * Verifies the signature and expiry as before, then refuses any token issued before the user's
     * password last changed. A password reset therefore ends every session on every device and tab.
     */
    private record RevokingJwtDecoder(ReactiveJwtDecoder delegate, TokenRevocationChecker checker)
            implements ReactiveJwtDecoder {

        @Override
        public Mono<Jwt> decode(String token) {
            return delegate.decode(token).flatMap(jwt -> checker
                    .isRevoked(jwt.getClaimAsString("userId"), jwt.getIssuedAt())
                    .flatMap(revoked -> revoked
                            ? Mono.error(new BadJwtException(
                                    "Token was issued before the last password change"))
                            : Mono.just(jwt)));
        }
    }

    private ReactiveJwtDecoder createDecoder() throws Exception {
        if (jwtPublicKey != null && !jwtPublicKey.isBlank()) {
            RSAPublicKey publicKey = (RSAPublicKey) KeyFactory.getInstance("RSA")
                    .generatePublic(new X509EncodedKeySpec(Decoders.BASE64.decode(jwtPublicKey)));
            return NimbusReactiveJwtDecoder.withPublicKey(publicKey).build();
        }
        SecretKey key = Keys.hmacShaKeyFor(Decoders.BASE64.decode(jwtSecret));
        return NimbusReactiveJwtDecoder.withSecretKey(key).build();
    }
}
