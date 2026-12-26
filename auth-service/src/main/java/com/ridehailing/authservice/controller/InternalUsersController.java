package com.ridehailing.authservice.controller;

import com.ridehailing.authservice.common.ApiResponse;
import com.ridehailing.authservice.dto.InternalRatingUpdateRequest;
import com.ridehailing.authservice.dto.InternalUserResponse;
import com.ridehailing.authservice.exception.UserNotFoundException;
import com.ridehailing.authservice.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
@RequestMapping("/api/internal/users")
@RequiredArgsConstructor
public class InternalUsersController {

    private final UserRepository userRepository;

    @GetMapping("/{id}")
    public ResponseEntity<ApiResponse<InternalUserResponse>> getUser(@PathVariable UUID id) {
        InternalUserResponse response = userRepository.findById(id)
                .map(InternalUserResponse::from)
                .orElseThrow(() -> new UserNotFoundException("User not found: " + id));
        return ResponseEntity.ok(ApiResponse.success("User fetched", response));
    }

    @PutMapping("/{id}/rating")
    public ResponseEntity<ApiResponse<String>> updateRating(@PathVariable UUID id,
                                                            @RequestBody InternalRatingUpdateRequest request) {
        var user = userRepository.findById(id)
                .orElseThrow(() -> new UserNotFoundException("User not found: " + id));
        user.setRating(request.getRating());
        userRepository.save(user);
        return ResponseEntity.ok(ApiResponse.success("Rating updated", "OK"));
    }
}
