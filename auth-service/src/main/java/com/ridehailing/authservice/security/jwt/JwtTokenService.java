package com.ridehailing.authservice.security.jwt;

import java.security.Key;
import java.security.KeyFactory;
import java.security.interfaces.RSAPrivateKey;
import java.security.interfaces.RSAPublicKey;
import java.security.spec.PKCS8EncodedKeySpec;
import java.security.spec.X509EncodedKeySpec;
import java.util.Date;
import java.util.HashMap;
import java.util.Map;
import java.util.function.Function;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.SignatureAlgorithm;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.stereotype.Service;

import com.ridehailing.authservice.entity.User;

import io.jsonwebtoken.io.Decoders;
import io.jsonwebtoken.security.Keys;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

@Service
@Slf4j
@RequiredArgsConstructor
public class JwtTokenService {

    private static final long PASSWORD_CHANGE_WINDOW_MS = 15L * 60L * 1000L;

    @Value("${jwt.secret}")
    private String jwtSecret;

    @Value("${jwt.private-key:}")
    private String jwtPrivateKey;

    @Value("${jwt.public-key:}")
    private String jwtPublicKey;

    @Value("${jwt.expiration}")
    private long jwtExpirationMs;

    @Value("${jwt.refresh-expiration}")
    private long refreshExpiration;

    private final TokenRevocationService tokenRevocationService;


    public String generateToken(UserDetails userDetails) {

        Map<String, Object> claims = new HashMap<>();

        if (userDetails instanceof User user) {
            claims.put("role", user.getRole().name());
            claims.put("name", user.getName());
            claims.put("userId", user.getId().toString());
        }
        return buildToken(claims, userDetails, jwtExpirationMs);
    }

    public String generatePasswordChangeToken(UserDetails userDetails) {

        Map<String, Object> claims = new HashMap<>();
        claims.put("purpose", "PASSWORD_CHANGE");

        if (userDetails instanceof User user) {
            claims.put("role", user.getRole().name());
            claims.put("userId", user.getId().toString());
        }

        return buildToken(claims, userDetails, PASSWORD_CHANGE_WINDOW_MS);
    }

    public String extractPurpose(String token) {
        return extractClaim(token, claims -> claims.get("purpose", String.class));
    }

    public String generateRefreshToken(UserDetails userDetails) {

        Map<String, Object> claims = new HashMap<>();

        if (userDetails instanceof User user) {
            claims.put("userId", user.getId().toString());
        }

        return buildToken(claims, userDetails, refreshExpiration);
    }

    public String extractUserID(String token) {
        return extractClaim(token, claims -> claims.get("userId", String.class));
    }

    public String extractRole(String token) {
        return extractClaim(token, claims -> claims.get("role", String.class));
    }

    public boolean isTokenValid(String token, UserDetails userDetails) {
        final String username = extractUsername(token);
        return username.equals(userDetails.getUsername())
                && !isTokenExpired(token)
                && !isRevoked(token);
    }

    /**
     * True when the token was issued before this user's password last changed. Checked on every
     * verification, including the refresh path, so a reset ends every session that predates it.
     */
    public boolean isRevoked(String token) {
        try {
            String userId = extractUserID(token);
            Date issuedAt = extractClaim(token, Claims::getIssuedAt);
            return tokenRevocationService.isRevoked(userId, issuedAt == null ? null : issuedAt.toInstant());
        } catch (RuntimeException malformed) {
            return false;
        }
    }

    private boolean isTokenExpired(String token) {
        return extractExpiration(token).before(new Date());
    }

    private Date extractExpiration(String token) {
        return extractClaim(token, Claims::getExpiration);
    }

    public String extractUsername(String token) {
        return extractClaim(token, Claims::getSubject);
    }

    public <T> T extractClaim(String token, Function<Claims, T> claimsResolver) {
        final Claims claims = extractAllClaims(token);
        return claimsResolver.apply(claims);
    }

    public Claims extractAllClaims(String token) {
        return Jwts.parserBuilder()
                .setSigningKey(getSigningKey())
                .build()
                .parseClaimsJws(token)
                .getBody();
    }

    private String buildToken(Map<String, Object> extraClaims, UserDetails userDetails, long expiration) {
        if (isRsaConfigured()) {
            return Jwts.builder()
                    .setClaims(extraClaims)
                    .setSubject(userDetails.getUsername())
                    .setIssuedAt(new Date(System.currentTimeMillis()))
                    .setExpiration(new Date(System.currentTimeMillis() + expiration))
                    .signWith(getRsaPrivateKey(), SignatureAlgorithm.RS256)
                    .compact();
        }
        return Jwts.builder()
                .setClaims(extraClaims)
                .setSubject(userDetails.getUsername())
                .setIssuedAt(new Date(System.currentTimeMillis()))
                .setExpiration(new Date(System.currentTimeMillis() + expiration))
                .signWith(getSigningKey(), SignatureAlgorithm.HS256)
                .compact();
    }

    private Key getSigningKey() {
        if (isRsaConfigured()) {
            return getRsaPublicKey();
        }
        byte[] keyBytes = Decoders.BASE64.decode(jwtSecret);
        return Keys.hmacShaKeyFor(keyBytes);
    }

    private boolean isRsaConfigured() {
        return jwtPrivateKey != null && !jwtPrivateKey.isBlank()
                && jwtPublicKey != null && !jwtPublicKey.isBlank();
    }

    private RSAPrivateKey getRsaPrivateKey() {
        try {
            return (RSAPrivateKey) KeyFactory.getInstance("RSA")
                    .generatePrivate(new PKCS8EncodedKeySpec(Decoders.BASE64.decode(jwtPrivateKey)));
        } catch (Exception e) {
            throw new IllegalStateException("Invalid JWT RSA private key", e);
        }
    }

    private RSAPublicKey getRsaPublicKey() {
        try {
            return (RSAPublicKey) KeyFactory.getInstance("RSA")
                    .generatePublic(new X509EncodedKeySpec(Decoders.BASE64.decode(jwtPublicKey)));
        } catch (Exception e) {
            throw new IllegalStateException("Invalid JWT RSA public key", e);
        }
    }
}
