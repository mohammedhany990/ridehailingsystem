package com.ridehailing.apigateway.config;

import io.jsonwebtoken.io.Decoders;
import io.jsonwebtoken.security.Keys;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.oauth2.jwt.ReactiveJwtDecoder;
import org.springframework.security.oauth2.jwt.NimbusReactiveJwtDecoder;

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
    public ReactiveJwtDecoder reactiveJwtDecoder() throws Exception {
        if (jwtPublicKey != null && !jwtPublicKey.isBlank()) {
            RSAPublicKey publicKey = (RSAPublicKey) KeyFactory.getInstance("RSA")
                    .generatePublic(new X509EncodedKeySpec(Decoders.BASE64.decode(jwtPublicKey)));
            return NimbusReactiveJwtDecoder.withPublicKey(publicKey).build();
        }
        SecretKey key = Keys.hmacShaKeyFor(Decoders.BASE64.decode(jwtSecret));
        return NimbusReactiveJwtDecoder.withSecretKey(key).build();
    }
}
