package com.ridehailing.userservice.service;

import com.ridehailing.contract.ApiResponse;
import com.ridehailing.contract.UserCode;
import com.ridehailing.userservice.dto.*;
import com.ridehailing.userservice.entity.DriverProfile;
import com.ridehailing.userservice.entity.DriverStatus;
import com.ridehailing.userservice.entity.Vehicle;
import com.ridehailing.userservice.exception.DriverProfileAlreadyExistsException;
import com.ridehailing.userservice.exception.DriverProfileNotFoundException;
import com.ridehailing.userservice.exception.InvalidDriverStateException;
import com.ridehailing.userservice.exception.LicenseNumberAlreadyExistsException;
import com.ridehailing.userservice.exception.PlateNumberAlreadyExistsException;
import com.ridehailing.userservice.repository.DriverProfileRepository;
import jakarta.transaction.Transactional;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;

@RequiredArgsConstructor
@Service
@Transactional
@Slf4j
public class DriverProfileService {

    private final DriverProfileRepository driverProfileRepository;
    private final com.ridehailing.userservice.repository.VehicleRepository vehicleRepository;
    private final DriverAvailabilityService driverAvailabilityService;

    /**
     * Keeps the online-session ledger in step with the driver's status without ever letting a
     * ledger problem reach the driver flow.
     */
    private void recordAvailability(UUID userId, boolean online) {
        if (driverAvailabilityService == null) {
            return;
        }
        try {
            if (online) {
                driverAvailabilityService.recordOnline(userId);
            } else {
                driverAvailabilityService.recordOffline(userId);
            }
        } catch (Exception e) {
            log.warn("Availability ledger skipped for driver {}: {}", userId, e.toString());
        }
    }


    @Transactional
    public ApiResponse<DriverProfileResponse> registerDriverProfile(UUID userId, CreateDriverRequest request) {

        if (driverProfileRepository.existsByUserId(userId)) {
            throw new DriverProfileAlreadyExistsException("Driver profile already exists");
        }

        if (driverProfileRepository.existsByLicenseNumber(request.getLicenseNumber())) {
            throw new LicenseNumberAlreadyExistsException("License number already exists");
        }

        DriverProfile driver = DriverProfile.builder()
                .userId(userId)
                .licenseNumber(request.getLicenseNumber())
                .status(DriverStatus.OFFLINE)
                .createdAt(LocalDateTime.now())
                .build();

        CreateVehicleRequest vehicleRequest = request.getVehicle();
        if (vehicleRequest != null && vehicleRepository.existsByPlateNumber(vehicleRequest.getPlateNumber())) {
            throw new PlateNumberAlreadyExistsException("Plate number already exists");
        }

        DriverProfile saved = driverProfileRepository.save(driver);

        if (vehicleRequest != null) {
            Vehicle vehicle = vehicleRepository.save(Vehicle.builder()
                    .driverProfile(saved)
                    .vehicleType(vehicleRequest.getVehicleType())
                    .plateNumber(vehicleRequest.getPlateNumber())
                    .make(vehicleRequest.getMake())
                    .model(vehicleRequest.getModel())
                    .color(vehicleRequest.getColor())
                    .year(vehicleRequest.getYear())
                    .createdAt(LocalDateTime.now())
                    .build());
            saved.setVehicle(vehicle);
        }

        return ApiResponse.success(UserCode.DRIVER_PROFILE_CREATED, "Driver profile created successfully", mapToResponse(saved));
    }


    @Transactional
    public ApiResponse<List<DriverProfileResponse>> getDriverProfiles() {

        List<DriverProfileResponse> result = driverProfileRepository.findAll()
                .stream()
                .map(this::mapToResponse)
                .toList();

        return ApiResponse.success(UserCode.DRIVERS_FETCHED, "Drivers fetched successfully", result);
    }

    @Transactional
    public ApiResponse<DriverProfileDetailsResponse> getDriverProfile(UUID userId) {

        DriverProfile driver = driverProfileRepository.findByUserIdWithVehicle(userId)
                .orElseThrow(() -> new DriverProfileNotFoundException("Driver profile not found"));

        VehicleResponse vehicle = mapVehicle(driver.getVehicle());

        DriverProfileDetailsResponse response = DriverProfileDetailsResponse.builder()
                .id(driver.getId())
                .userId(driver.getUserId())
                .licenseNumber(driver.getLicenseNumber())
                .totalRides(driver.getTotalRides())
                .rating(driver.getRating())
                .totalRatings(driver.getTotalRatings())
                .createdAt(driver.getCreatedAt())
                .driverStatus(driver.getStatus())
                .currentLat(driver.getCurrentLat())
                .currentLng(driver.getCurrentLng())
                .locationUpdatedAt(driver.getLocationUpdatedAt())
                .vehicle(vehicle)
                .build();

        return ApiResponse.success(UserCode.DRIVER_PROFILE_FOUND, "Driver profile found", response);
    }


    @Transactional(Transactional.TxType.SUPPORTS)
    public ApiResponse<String> getDriverStatus(UUID userId) {

        DriverProfile driver = findDriverByUserId(userId);

        return ApiResponse.success(UserCode.DRIVER_STATUS_FETCHED, "Driver status fetched successfully", driver.getStatus().name());
    }

    @Transactional(Transactional.TxType.SUPPORTS)
    public java.util.Map<String, String> vehicleTypesFor(List<UUID> userIds) {
        java.util.Map<String, String> result = new java.util.HashMap<>();
        if (userIds == null || userIds.isEmpty()) {
            return result;
        }
        vehicleRepository.findVehicleTypesByUserIds(userIds)
                .forEach(v -> result.put(v.getUserId().toString(), v.getVehicleType().name()));
        return result;
    }

    /**
     * Takes the drivers of abandoned trips out of ON_RIDE. A driver who is merely silent keeps the
     * status they chose: availability is dispatch's question, and dispatch answers it with a
     * last-seen window rather than by rewriting the driver's switch.
     */
    @Transactional
    public void releaseStaleRides(List<UUID> driverIds) {

        List<DriverProfile> drivers =
                driverProfileRepository.findByUserIdIn(driverIds);

        List<DriverProfile> abandoned = drivers.stream()
                .filter(driver -> driver.getStatus() == DriverStatus.ON_RIDE)
                .toList();

        abandoned.forEach(driver -> {
            driver.setStatus(DriverStatus.OFFLINE);
            recordAvailability(driver.getUserId(), false);
        });

        driverProfileRepository.saveAll(abandoned);
    }

    @Transactional
    public void markDriversOffline(List<UUID> driverIds) {

        List<DriverProfile> drivers =
                driverProfileRepository.findByUserIdIn(driverIds);

        drivers.forEach(driver -> {
            driver.setStatus(DriverStatus.OFFLINE);
            recordAvailability(driver.getUserId(), false);
        });

        driverProfileRepository.saveAll(drivers);
    }

    @Transactional
    public ApiResponse<String> updateDriverStatus(UUID userId, DriverStatus status) {

        DriverProfile driver = findDriverByUserId(userId);
        driver.setStatus(status);
        recordAvailability(userId, status != DriverStatus.OFFLINE);

        return ApiResponse.success(UserCode.DRIVER_STATUS_UPDATED, "Driver status updated", driver.getStatus().name());
    }

    public ApiResponse<List<StatusResponse>> getStatuses() {

        List<StatusResponse> statuses = Arrays.stream(DriverStatus.values())
                .map(s -> StatusResponse.builder()
                        .key(s.name())
                        .label(formatStatus(s))
                        .build()
                )
                .toList();

        return ApiResponse.success(UserCode.AVAILABLE_STATUSES, "Available statuses", statuses);
    }

    @Transactional
    public ApiResponse<String> goOnline(UUID userId) {

        DriverProfile driver = findDriverByUserId(userId);

        if (driver.getStatus() == DriverStatus.ON_RIDE) {
            throw new InvalidDriverStateException("Driver is currently on ride");
        }

        if (driver.getVehicle() == null) {
            throw new InvalidDriverStateException("Add your vehicle before going online");
        }

        driver.goOnline();
        recordAvailability(userId, true);

        return ApiResponse.success(UserCode.DRIVER_ONLINE, "Driver is now online", driver.getStatus().name());
    }

    @Transactional
    public ApiResponse<String> goOffline(UUID userId) {

        DriverProfile driver = findDriverByUserId(userId);

        if (driver.getStatus() == DriverStatus.ON_RIDE) {
            throw new InvalidDriverStateException("Cannot go offline during ride");
        }

        driver.goOffline();
        recordAvailability(userId, false);

        return ApiResponse.success(UserCode.DRIVER_OFFLINE, "Driver is now offline", driver.getStatus().name());
    }

    @Transactional
    public ApiResponse<String> startRide(UUID userId) {

        DriverProfile driver = findDriverByUserId(userId);

        if (driver.getStatus() == DriverStatus.ON_RIDE) {
            return ApiResponse.success(UserCode.RIDE_ALREADY_STARTED, "Ride already started", driver.getStatus().name());
        }

        if (driver.getStatus() != DriverStatus.AVAILABLE) {
            throw new InvalidDriverStateException("Driver not available");
        }

        driver.startRide();

        return ApiResponse.success(UserCode.RIDE_STARTED, "Ride started", driver.getStatus().name());
    }


    @Transactional
    public ApiResponse<String> finishRide(UUID userId) {

        DriverProfile driver = findDriverByUserId(userId);

        if (driver.getStatus() != DriverStatus.ON_RIDE) {
            return ApiResponse.success(UserCode.RIDE_ALREADY_FINISHED, "Ride already finished", driver.getStatus().name());
        }

        driver.finishRide();

        return ApiResponse.success(UserCode.RIDE_FINISHED, "Ride finished", driver.getStatus().name());
    }

    @Transactional
    public ApiResponse<String> releaseRide(UUID userId) {

        DriverProfile driver = findDriverByUserId(userId);
        boolean released = driver.releaseRide();

        return released
                ? ApiResponse.success(UserCode.DRIVER_RELEASED, "Driver released", driver.getStatus().name())
                : ApiResponse.success(UserCode.DRIVER_NOT_ON_RIDE, "Driver was not on a ride", driver.getStatus().name());
    }


    @Transactional
    public ApiResponse<String> updateLocation(UUID userId, Double lat, Double lng) {

        validateLocation(lat, lng);

        DriverProfile driver = findDriverByUserId(userId);

        driver.updateLocation(lat, lng);

        return ApiResponse.success(UserCode.LOCATION_UPDATED, "Location updated", "Lat: " + lat + ", Lng: " + lng);
    }


    @Transactional
    public ApiResponse<String> deleteDriverProfile(UUID userId) {

        DriverProfile driver = findDriverByUserId(userId);
        driverProfileRepository.delete(driver);

        return ApiResponse.success(UserCode.DRIVER_DELETED, "Driver deleted", driver.getId().toString());
    }

    private void validateLocation(Double lat, Double lng) {

        if (lat == null || lng == null) {
            throw new IllegalArgumentException("Location cannot be null");
        }

        if (lat < -90 || lat > 90) {
            throw new IllegalArgumentException("Invalid latitude");
        }

        if (lng < -180 || lng > 180) {
            throw new IllegalArgumentException("Invalid longitude");
        }
    }


    private DriverProfile findDriverByUserId(UUID userId) {

        return driverProfileRepository.findByUserId(userId)
                .orElseThrow(() ->
                        new DriverProfileNotFoundException("Driver profile not found"));
    }


    private DriverProfileResponse mapToResponse(DriverProfile driver) {

        return DriverProfileResponse.builder()
                .id(driver.getId())
                .userId(driver.getUserId())
                .licenseNumber(driver.getLicenseNumber())
                .driverStatus(driver.getStatus())
                .currentLat(driver.getCurrentLat())
                .currentLng(driver.getCurrentLng())
                .totalRides(driver.getTotalRides())
                .createdAt(driver.getCreatedAt())
                .build();
    }

    private VehicleResponse mapVehicle(Vehicle vehicle) {

        if (vehicle == null) {
            return null;
        }

        return VehicleResponse.builder()
                .id(vehicle.getId())
                .vehicleType(vehicle.getVehicleType())
                .plateNumber(vehicle.getPlateNumber())
                .make(vehicle.getMake())
                .model(vehicle.getModel())
                .color(vehicle.getColor())
                .year(vehicle.getYear())
                .build();
    }

    private String formatStatus(DriverStatus status) {
        return switch (status) {
            case OFFLINE -> "Offline";
            case AVAILABLE -> "Available";
            case ON_RIDE -> "On Ride";
            case BUSY -> "Busy";

        };

    }

    public ApiResponse<DriverCardResponse> driverCard(UUID userId) {

        DriverProfile profile = driverProfileRepository.findByUserIdWithVehicle(userId)
                .orElseThrow(() -> new DriverProfileNotFoundException("Driver profile not found: " + userId));

        return ApiResponse.success(
                UserCode.DRIVER_PROFILE_FOUND,
                "Driver card",
                DriverCardResponse.builder()
                        .userId(profile.getUserId())
                        .rating(profile.getRating())
                        .totalRatings(profile.getTotalRatings())
                        .totalRides(profile.getTotalRides())
                        .vehicle(mapVehicle(profile.getVehicle()))
                        .build());
    }

    public ApiResponse<String> applyRating(UUID userId, InternalRatingUpdateRequest request) {

        DriverProfile profile = driverProfileRepository.findByUserId(userId)
                .orElseThrow(() -> new DriverProfileNotFoundException("Driver profile not found: " + userId));

        profile.setRating(request.getRating());

        if (request.getTotalRatings() != null) {
            profile.setTotalRatings(request.getTotalRatings().intValue());
        }

        driverProfileRepository.save(profile);

        return ApiResponse.success(UserCode.RATING_UPDATED, "Rating updated", "OK");
    }

}