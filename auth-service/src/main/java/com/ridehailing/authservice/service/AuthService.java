package com.ridehailing.authservice.service;

import com.ridehailing.contract.ApiResponse;
import com.ridehailing.contract.AuthCode;
import com.ridehailing.authservice.dto.*;
import com.ridehailing.authservice.entity.Role;
import com.ridehailing.authservice.entity.User;
import com.ridehailing.authservice.exception.*;
import com.ridehailing.authservice.oauth.GoogleTokenVerifier;
import com.ridehailing.authservice.oauth.GoogleUserInfo;
import com.ridehailing.authservice.otp.OtpService;
import com.ridehailing.authservice.otp.OtpType;
import com.ridehailing.authservice.repository.UserRepository;
import com.ridehailing.authservice.security.jwt.JwtTokenService;
import com.ridehailing.authservice.security.jwt.TokenRevocationService;
import jakarta.transaction.Transactional;

import java.time.Instant;
import lombok.RequiredArgsConstructor;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

@RequiredArgsConstructor
@Service
public class AuthService {
    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtTokenService jwtTokenService;
    private final AuthenticationManager authenticationManager;
    private final OtpService otpService;
    private final GoogleTokenVerifier googleTokenVerifier;
    private final TokenRevocationService tokenRevocationService;

    @Transactional
    public ApiResponse<String> register(RegisterRequest request) {

        if (userRepository.existsByEmail(request.getEmail())) {
            throw new UserAlreadyExistsException("Email is already in use");
        }

        if (request.getRole() != Role.RIDER && request.getRole() != Role.DRIVER) {
            throw new InvalidRoleException("Sign-up can only create a rider or a driver");
        }

        User user = User.builder()
                .name(request.getName())
                .email(request.getEmail())
                .phone(request.getPhone())
                .password(passwordEncoder.encode(request.getPassword()))
                .role(request.getRole())
                .enabled(false)
                .build();

        User savedUser = userRepository.save(user);

        otpService.send(
                savedUser,
                OtpType.EMAIL_VERIFICATION
        );

        return ApiResponse.success(AuthCode.REGISTERED, "User registered successfully, an OTP has been sent to your email", null);
    }


    public AuthResponse login(LoginRequest request) {

        authenticationManager.authenticate(
                new UsernamePasswordAuthenticationToken(
                        request.getEmail(),
                        request.getPassword()
                )
        );

        User user = getUserByEmail(request.getEmail());

        if (user.isSuspended()) {
            throw new UnauthorizedException("This account is suspended");
        }

        if (user.isMustChangePassword()) {
            return AuthResponse.builder()
                    .userId(user.getId())
                    .name(user.getName())
                    .email(user.getEmail())
                    .role(user.getRole())
                    .tokenType("Bearer")
                    .mustChangePassword(true)
                    .passwordChangeToken(jwtTokenService.generatePasswordChangeToken(user))
                    .build();
        }

        return buildAuthResponse(user);
    }

    @Transactional
    public AuthResponse changePassword(String token, ChangePasswordRequest request) {

        String email;
        String purpose;
        try {
            email = jwtTokenService.extractUsername(token);
            purpose = jwtTokenService.extractPurpose(token);
        } catch (RuntimeException malformed) {
            throw new UnauthorizedException("This password change link is no longer valid");
        }

        if (!"PASSWORD_CHANGE".equals(purpose)) {
            throw new UnauthorizedException("This password change link is no longer valid");
        }

        User user = getUserByEmail(email);

        if (!passwordEncoder.matches(request.currentPassword(), user.getPassword())) {
            throw new UnauthorizedException("That is not your current password");
        }

        if (passwordEncoder.matches(request.newPassword(), user.getPassword())) {
            throw new InvalidOtpException("Choose a password you have not used here before");
        }

        user.setPassword(passwordEncoder.encode(request.newPassword()));
        user.setMustChangePassword(false);
        userRepository.save(user);

        // Every token minted before this moment stops working on every device and tab; the fresh
        // tokens built below are minted after it, so this session carries on.
        tokenRevocationService.revokeAllBefore(user.getId().toString(), Instant.now());

        return buildAuthResponse(user);
    }

    public AuthResponse refreshToken(String refreshToken) {
        String email;
        try {
            email = jwtTokenService.extractUsername(refreshToken);
        } catch (RuntimeException malformed) {
            throw new InvalidRefreshToken("Invalid refresh token");
        }

        User user = getUserByEmail(email);

        if (!jwtTokenService.isTokenValid(refreshToken, user)) {
            throw new InvalidRefreshToken("Invalid refresh token");
        }

        if (user.isSuspended()) {
            throw new UnauthorizedException("This account is suspended");
        }

        return buildAuthResponse(user);
    }

    public AuthResponse loginWithGoogle(String idToken) {
        GoogleUserInfo googleUser = googleTokenVerifier.verify(idToken);
        return loginWithOAuth2(googleUser.name(), googleUser.email(), googleUser.subject(), "google");
    }

    @Transactional
    public AuthResponse loginWithOAuth2(String name, String email, String oauthId, String provider) {

        User user = userRepository.findByEmail(email)
                .map(existingUser -> {

                    if (existingUser.getOauthProvider() == null) {
                        existingUser.setOauthProvider(provider);
                        existingUser.setOauthId(oauthId);

                        return userRepository.save(existingUser);
                    }

                    return existingUser;
                })
                .orElseGet(() -> {

                    User newUser = User.builder()
                            .name(name)
                            .email(email)
                            .phone(null)
                            .oauthProvider(provider)
                            .oauthId(oauthId)
                            .role(Role.RIDER)
                            .enabled(true)
                            .build();

                    return userRepository.save(newUser);
                });

        return buildAuthResponse(user);
    }


    @Transactional
    public void verifyEmail(VerifyEmailRequest req) {

        User user = getUserByEmail(req.getEmail());

        otpService.verify(
                user,
                OtpType.EMAIL_VERIFICATION,
                req.getOtp()
        );

        user.setEnabled(true);

        userRepository.save(user);
    }

    public ApiResponse<String> resendVerificationOtp(ResendVerificationOtpRequest request) {

        User user = getUserByEmail(request.getEmail());

        if (user.isEnabled()) {
            throw new EmailVerifiedException("Email already verified");
        }

        otpService.send(
                user,
                OtpType.EMAIL_VERIFICATION
        );

        return ApiResponse.success(AuthCode.VERIFICATION_CODE_SENT, "OTP sent successfully", null);
    }

    public ApiResponse<String> sendResetPasswordOtp(ForgotPasswordRequest request) {

        userRepository.findByEmail(request.getEmail())
                .ifPresent(user ->
                        otpService.send(
                                user,
                                OtpType.PASSWORD_RESET
                        )
                );

        return ApiResponse.success(AuthCode.PASSWORD_RESET_CODE_SENT, "If the account exists, an OTP has been sent", null);
    }

    @Transactional
    public ApiResponse<String> resetPassword(ResetPasswordRequest request) {

        User user = getUserByEmail(request.getEmail());

        otpService.verify(
                user,
                OtpType.PASSWORD_RESET,
                request.getOtp()
        );

        user.setPassword(passwordEncoder.encode(request.getNewPassword()));
        user.setMustChangePassword(false);

        userRepository.save(user);

        // A reset ends every session that predates it, on every device and tab.
        tokenRevocationService.revokeAllBefore(user.getId().toString(), Instant.now());

        return ApiResponse.success(AuthCode.PASSWORD_RESET, "Password reset successfully", null);
    }


    private AuthResponse buildAuthResponse(User user) {

        String accessToken =
                jwtTokenService.generateToken(user);

        String refreshToken =
                jwtTokenService.generateRefreshToken(user);

        return AuthResponse.builder()
                .userId(user.getId())
                .name(user.getName())
                .email(user.getEmail())
                .role(user.getRole())
                .accessToken(accessToken)
                .refreshToken(refreshToken)
                .tokenType("Bearer")
                .build();
    }

    private User getUserByEmail(String email) {
        return userRepository.findByEmail(email)
                .orElseThrow(() -> new UserNotFoundException("User not found"));
    }


}
