package com.ridehailing.authservice.controller;

import com.ridehailing.contract.ApiResponse;
import com.ridehailing.contract.AuthCode;
import com.ridehailing.authservice.dto.*;
import com.ridehailing.authservice.service.AuthService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
//import org.springframework.security.oauth2.core.user.OAuth2User;
//import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/auth")
@RequiredArgsConstructor
@Tag(
        name = "Authentication",
        description = "Authentication APIs"
)
public class AuthController {

    private final AuthService authService;

    @PostMapping("/register")
    @Operation(summary = "Register new user")
    public ResponseEntity<ApiResponse<String>> register(@Valid @RequestBody RegisterRequest request) {

        return ResponseEntity.ok(authService.register(request));
    }

    @PostMapping("/login")
    @Operation(summary = "Login using email and password")
    public ResponseEntity<ApiResponse<AuthResponse>> login(@Valid @RequestBody LoginRequest request) {

        AuthResponse response = authService.login(request);

        return ResponseEntity.ok(
                ApiResponse.success(AuthCode.LOGGED_IN, "Login successful", response)
        );
    }

    @PostMapping("/google")
    @Operation(summary = "Login or register using a Google ID token")
    public ResponseEntity<ApiResponse<AuthResponse>> loginWithGoogle(@Valid @RequestBody GoogleLoginRequest request) {

        AuthResponse response = authService.loginWithGoogle(request.getIdToken());

        return ResponseEntity.ok(
                ApiResponse.success(AuthCode.GOOGLE_LOGGED_IN, "Login successful", response)
        );
    }

    @PostMapping("/change-password")
    @Operation(summary = "Set a new password with the short-lived token from a forced change")
    public ResponseEntity<ApiResponse<AuthResponse>> changePassword(
            @RequestHeader("Authorization") String bearerToken,
            @Valid @RequestBody ChangePasswordRequest request
    ) {
        String token = bearerToken.startsWith("Bearer ") ? bearerToken.substring(7) : bearerToken;
        AuthResponse response = authService.changePassword(token, request);
        return ResponseEntity.ok(ApiResponse.success(AuthCode.PASSWORD_RESET, "Password changed", response));
    }

    @PostMapping("/refresh")
    @Operation(summary = "Refresh access token")
    public ResponseEntity<ApiResponse<AuthResponse>> refreshToken(@RequestHeader("Refresh-Token") String refreshToken    ) {

        AuthResponse response = authService.refreshToken(refreshToken);

        return ResponseEntity.ok(
                ApiResponse.success(AuthCode.TOKEN_REFRESHED, "Token refreshed successfully", response)
        );
    }

//    @GetMapping("/oauth2/success")
//    @Operation(
//            summary = "OAuth2 login success callback"
//    )
//    public ResponseEntity<ApiResponse<AuthResponse>> oauth2Success(
//            @AuthenticationPrincipal
//            OAuth2User oauth2User
//    ) {
//
//        String email =
//                oauth2User.getAttribute("email");
//
//        String name =
//                oauth2User.getAttribute("name");
//
//        String oauthId =
//                oauth2User.getAttribute("sub");
//
//        AuthResponse response =
//                authService.loginWithOAuth2(
//                        name,
//                        email,
//                        oauthId,
//                        "google"
//                );
//
//        return ResponseEntity.ok(
//                ApiResponse.<AuthResponse>builder()
//                        .success(true)
//                        .message(
//                                "OAuth2 login successful"
//                        )
//                        .data(response)
//                        .build()
//        );
//    }

    @GetMapping("/validate")
    @Operation(summary = "Validate JWT token")
    public ResponseEntity<ApiResponse<String>> validate() {

        return ResponseEntity.ok(
                ApiResponse.success(AuthCode.TOKEN_VALID, "Token is valid", "valid")
        );
    }

    @PostMapping("/verify-email")
    @Operation(summary = "Verify email using OTP")
    public ResponseEntity<ApiResponse<String>> verifyEmail(@Valid @RequestBody VerifyEmailRequest request) {

        authService.verifyEmail(request);

        return ResponseEntity.ok(
                ApiResponse.success(AuthCode.EMAIL_VERIFIED, "Email verified successfully", null)
        );
    }

    @PostMapping("/resend-verification-otp")
    @Operation(summary = "Resend email verification OTP")
    public ResponseEntity<ApiResponse<String>> resendVerificationOtp(@Valid @RequestBody ResendVerificationOtpRequest request) {

        return ResponseEntity.ok(authService.resendVerificationOtp(request));
    }

    @PostMapping("/forgot-password")
    @Operation(summary = "Send password reset OTP")
    public ResponseEntity<ApiResponse<String>> forgotPassword(@Valid @RequestBody ForgotPasswordRequest request) {

        return ResponseEntity.ok(
                authService.sendResetPasswordOtp(request)
        );
    }

    @PostMapping("/reset-password")
    @Operation(summary = "Reset password using OTP")
    public ResponseEntity<ApiResponse<String>> resetPassword(@Valid @RequestBody ResetPasswordRequest request) {

        return ResponseEntity.ok(authService.resetPassword(request)
        );
    }
}