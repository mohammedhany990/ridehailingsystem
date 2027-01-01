package com.ridehailing.authservice.security.jwt;

import com.ridehailing.authservice.entity.Role;
import com.ridehailing.authservice.entity.User;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.util.Base64;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class JwtTokenServiceRs256Test {

    private JwtTokenService service;
    private KeyPair keyPair;
    private User user;

    @BeforeEach
    void setUp() throws Exception {
        KeyPairGenerator generator = KeyPairGenerator.getInstance("RSA");
        generator.initialize(2048);
        keyPair = generator.generateKeyPair();

        service = new JwtTokenService(org.mockito.Mockito.mock(TokenRevocationService.class));
        ReflectionTestUtils.setField(service, "jwtSecret",
                Base64.getEncoder().encodeToString(new byte[64]));
        ReflectionTestUtils.setField(service, "jwtPrivateKey",
                Base64.getEncoder().encodeToString(keyPair.getPrivate().getEncoded()));
        ReflectionTestUtils.setField(service, "jwtPublicKey",
                Base64.getEncoder().encodeToString(keyPair.getPublic().getEncoded()));
        ReflectionTestUtils.setField(service, "jwtExpirationMs", 3600000L);
        ReflectionTestUtils.setField(service, "refreshExpiration", 604800000L);

        user = User.builder()
                .id(UUID.randomUUID()).name("Rider").email("rider@test.com")
                .role(Role.RIDER).enabled(true).build();
    }

    @Test
    void generatesRs256TokenVerifiableWithPublicKey() {
        String token = service.generateToken(user);

        String alg = Jwts.parserBuilder()
                .setSigningKey(keyPair.getPublic())
                .build()
                .parseClaimsJws(token)
                .getHeader().getAlgorithm();
        assertThat(alg).isEqualTo("RS256");

        assertThat(service.extractUsername(token)).isEqualTo("rider@test.com");
        assertThat(service.extractRole(token)).isEqualTo("RIDER");
        assertThat(service.extractUserID(token)).isEqualTo(user.getId().toString());
        assertThat(service.isTokenValid(token, user)).isTrue();
    }

    @Test
    void hs256AndRs256TokensDoNotCrossValidate() {
        String rsToken = service.generateToken(user);

        JwtTokenService hsService = new JwtTokenService(org.mockito.Mockito.mock(TokenRevocationService.class));
        String secret = Base64.getEncoder().encodeToString(new byte[64]);
        ReflectionTestUtils.setField(hsService, "jwtSecret", secret);
        ReflectionTestUtils.setField(hsService, "jwtPrivateKey", "");
        ReflectionTestUtils.setField(hsService, "jwtPublicKey", "");
        ReflectionTestUtils.setField(hsService, "jwtExpirationMs", 3600000L);
        ReflectionTestUtils.setField(hsService, "refreshExpiration", 604800000L);

        String hsToken = hsService.generateToken(user);
        String hsAlg = Jwts.parserBuilder()
                .setSigningKey(Keys.hmacShaKeyFor(Base64.getDecoder().decode(secret)))
                .build()
                .parseClaimsJws(hsToken)
                .getHeader().getAlgorithm();
        assertThat(hsAlg).isEqualTo("HS256");

        assertThatThrownBy(() -> service.extractUsername(hsToken)).isInstanceOf(Exception.class);
        assertThatThrownBy(() -> hsService.extractUsername(rsToken)).isInstanceOf(Exception.class);
    }
}
