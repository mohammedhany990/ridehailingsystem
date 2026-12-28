package com.ridehailing.rideservice.controller;

import com.ridehailing.contract.ApiResponse;
import com.ridehailing.contract.RideCode;
import com.ridehailing.rideservice.dto.DriverTripFactResponse;
import com.ridehailing.rideservice.service.EarningsTripService;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/**
 * Internal read used by payment-service to attach trip facts to the money it already holds.
 * Not routed through the gateway: it is called service to service.
 */
@RestController
@RequestMapping("/api/internal/rides")
@RequiredArgsConstructor
public class InternalRideController {

    private final EarningsTripService earningsTripService;

    @GetMapping("/driver/{driverId}")
    public ResponseEntity<ApiResponse<List<DriverTripFactResponse>>> driverTrips(
            @PathVariable UUID driverId,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return ResponseEntity.ok(ApiResponse.success(
                RideCode.DRIVER_TRIPS_FETCHED,
                "Driver trips retrieved",
                earningsTripService.tripsForDriver(driverId, from, to)));
    }
}
