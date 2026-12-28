package com.ridehailing.userservice.controller;

import com.ridehailing.contract.ApiResponse;
import com.ridehailing.userservice.dto.DriverProfileDetailsResponse;
import com.ridehailing.userservice.service.DriverProfileService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
@RequestMapping("/api/drivers/admin")
@RequiredArgsConstructor
public class AdminDriverController {

    private final DriverProfileService driverProfileService;

    @GetMapping("/{userId}")
    public ResponseEntity<ApiResponse<DriverProfileDetailsResponse>> driverProfile(@PathVariable UUID userId) {
        return ResponseEntity.ok(driverProfileService.getDriverProfile(userId));
    }
}
