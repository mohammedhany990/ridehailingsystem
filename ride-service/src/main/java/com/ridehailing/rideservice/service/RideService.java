package com.ridehailing.rideservice.service;


import com.ridehailing.rideservice.client.dto.RouteRequest;
import com.ridehailing.rideservice.client.dto.RouteResponse;
import com.ridehailing.contract.ApiResponse;
import com.ridehailing.contract.RideCode;
import com.ridehailing.rideservice.dto.*;
import com.ridehailing.rideservice.entity.*;
import com.ridehailing.rideservice.event.RideEvent;
import com.ridehailing.rideservice.kafka.RideEventPublisher;
import com.ridehailing.rideservice.exception.*;
import com.ridehailing.rideservice.mapper.RideMapper;
import com.ridehailing.rideservice.repository.*;
import jakarta.transaction.Transactional;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
@Transactional
public class RideService {
    private final RideRemoteService rideRemoteService;
    private final RideRepository rideRepository;
    private final DispatchOfferRepository dispatchOfferRepository;
    private final RideMatchingService rideMatchingService;
    private final DispatchService dispatchService;
    private final FareCalculationService fareCalculationService;
    private final RideMapper rideMapper;
    private final RideOfferDetailsService rideOfferDetailsService;
    private final RideEventPublisher rideEventPublisher;
    private final RideEventOutboxRepository rideEventOutboxRepository;
    private final TripBreadcrumbRepository tripBreadcrumbRepository;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private SuspensionGuard suspensionGuard;

    @Value("${ride.cancellation-fee:10.00}")
    private BigDecimal cancellationFee;

    @Value("${ride.minimum-fare:35.00}")
    @lombok.Setter
    private BigDecimal minimumFare = BigDecimal.ZERO;

    @Value("${ride.dispatch.batch-size:5}")
    private int dispatchBatchSize;

    public ApiResponse<RideResponse> requestRide(UUID riderId, RideRequest request, String bearerToken) {

        requireActive("rider", riderId);

        List<UUID> driverIds = rideMatchingService.findNearbyDrivers(
                request.getPickupLat(),
                request.getPickupLng(),
                request.getSearchRadiusKm(),
                bearerToken,
                dispatchBatchSize,
                vehicleTypeOf(request)
        );

        Ride ride = Ride.builder()
                .riderId(riderId)
                .activeRiderKey(riderId)
                .pickupLat(request.getPickupLat())
                .pickupLng(request.getPickupLng())
                .dropoffLat(request.getDropoffLat())
                .dropoffLng(request.getDropoffLng())
                .pickupAddress(request.getPickupAddress())
                .dropoffAddress(request.getDropoffAddress())
                .tripDurationMinutes(request.getTripDurationMinutes())
                .pickupAddressLanguage(languageOf(request.getPickupAddressLanguage()))
                .dropoffAddressLanguage(languageOf(request.getDropoffAddressLanguage()))
                .status(RideStatus.REQUESTED)
                .vehicleType(vehicleTypeOf(request))
                .proposedFare(request.getProposedFare() == null ? null : request.getProposedFare().max(minimumFare))
                .routeIndex(request.getRouteIndex())
                .estimatedFare(request.getEstimatedFare())
                .promoCode(request.getPromoCode() == null || request.getPromoCode().isBlank() ? null : request.getPromoCode().trim())
                .distanceKm(request.getDistanceKm())
                .requestedAt(Instant.now())
                .build();

        Ride saved;
        try {
            saved = rideRepository.saveAndFlush(ride);
        } catch (org.springframework.dao.DataIntegrityViolationException e) {
            throw new InvalidRideStateException("You already have an active ride");
        }

        rideEventPublisher.publish(RideEvent.of(
                "RIDE_REQUESTED", saved.getId(), saved.getRiderId(), null, null));

        dispatchService.createOffers(saved, driverIds);

        return ApiResponse.success(RideCode.RIDE_REQUESTED, "Ride requested", rideMapper.toResponse(saved));
    }

    private void requireActive(String role, UUID userId) {
        if (suspensionGuard != null) {
            suspensionGuard.requireActive(role, userId);
        }
    }

    private static String languageOf(String language) {
        return language == null || language.isBlank() ? null : language.toLowerCase(java.util.Locale.ROOT);
    }

    private static String vehicleTypeOf(RideRequest request) {
        String type = request.getVehicleType();
        return type == null || type.isBlank() ? "STANDARD" : type.toUpperCase();
    }

    public ApiResponse<RideResponse> acceptRide(UUID rideId, UUID callerId, AcceptRideRequest request) {

        if (!callerId.equals(request.getDriverId())) {
            throw new ForbiddenRideAccessException("You can only accept rides as yourself");
        }

        requireActive("driver", request.getDriverId());

        Ride ride = findRide(rideId);

        if (ride.getStatus() == RideStatus.REQUESTED
                && ride.getDriverId() == null
                && !dispatchService.isOffered(rideId, request.getDriverId())) {
            throw new ForbiddenRideAccessException("This ride was not offered to you");
        }

        boolean busy = rideRepository.existsByDriverIdAndStatusIn(
                request.getDriverId(),
                List.of(RideStatus.ACCEPTED, RideStatus.IN_PROGRESS)
        );

        if (busy) {
            throw new DriverNotAvailableException("Driver is busy");
        }

        int claimed;
        try {
            claimed = rideRepository.claimForDriver(rideId, request.getDriverId(), Instant.now());
        } catch (org.springframework.dao.DataIntegrityViolationException e) {
            throw new DriverNotAvailableException("Driver is busy");
        }

        if (claimed == 0) {
            throw new InvalidRideStateException("Ride is no longer open for acceptance");
        }

        Ride saved = findRide(rideId);

        dispatchService.resolveOnAccept(saved, request.getDriverId());

        rideEventPublisher.publish(RideEvent.of(
                "RIDE_ACCEPTED", saved.getId(), saved.getRiderId(), saved.getDriverId(), null));

        return ApiResponse.success(RideCode.RIDE_ACCEPTED, "Ride accepted", rideMapper.toResponse(saved));
    }


    public ApiResponse<String> declineRide(UUID rideId, UUID callerId, String bearerToken) {
        Ride ride = findRide(rideId);
        if (!dispatchService.decline(rideId, callerId)) {
            throw new InvalidRideStateException("This request is no longer offered to you");
        }
        if (ride.getStatus() == RideStatus.REQUESTED && !dispatchService.hasPendingOffers(rideId)) {
            try {
                List<UUID> more = rideMatchingService.findNearbyDrivers(
                        ride.getPickupLat(), ride.getPickupLng(), 10.0, bearerToken,
                        dispatchBatchSize + 10, ride.getVehicleType())
                        .stream()
                        .filter(id -> !dispatchService.alreadyOffered(rideId, id))
                        .limit(dispatchBatchSize)
                        .toList();
                if (!more.isEmpty()) {
                    dispatchService.createOffers(ride, more);
                }
            } catch (RuntimeException e) {
                log.warn("Could not look for other drivers for ride {}: {}", rideId, e.toString());
            }
        }
        return ApiResponse.success(RideCode.REQUEST_DECLINED, "Request declined", "DECLINED");
    }

    public ApiResponse<RideResponse> startRide(UUID rideId, UUID callerId, String bearerToken) {

        Ride ride = findRide(rideId);
        requireAssignedDriver(ride, callerId);

        ride.start();

        Ride saved = rideRepository.save(ride);

        rideRemoteService.startDriverRide(ride.getDriverId());

        rideEventPublisher.publish(RideEvent.of(
                "RIDE_STARTED", saved.getId(), saved.getRiderId(), saved.getDriverId(), null));

        return ApiResponse.success(RideCode.RIDE_STARTED, "Ride started", rideMapper.toResponse(saved));
    }

    public ApiResponse<RideResponse> completeRide(UUID rideId, UUID callerId, String bearerToken) {

        Ride ride = findRide(rideId);
        requireAssignedDriver(ride, callerId);

        ride.complete();

        RouteSummary route = routeFor(ride);

        Fare fare;
        if (ride.getNegotiatedAmount() != null) {
            BigDecimal agreed = ride.getNegotiatedAmount().max(minimumFare);
            fare = com.ridehailing.rideservice.entity.Fare.builder()
                    .ride(ride)
                    .baseFare(agreed)
                    .distanceKm(java.math.BigDecimal.valueOf(route.distanceKm()))
                    .surgeMultiplier(java.math.BigDecimal.ONE)
                    .totalAmount(agreed)
                    .currency("EGP")
                    .calculatedAt(Instant.now())
                    .build();
        } else {
            fare = fareCalculationService.calculate(
                    ride,
                    route.distanceKm(),
                    route.durationMinutes()
            );
        }

        ride.setFare(fare);

        Ride saved = rideRepository.save(ride);

        rideEventOutboxRepository.save(RideEventOutbox.pending(RideEvent.completed(
                saved.getId(), saved.getRiderId(), saved.getDriverId(), fare.getTotalAmount(), fare.getCurrency())));

        try {
            rideRemoteService.finishDriverRide(ride.getDriverId());
        } catch (RuntimeException e) {
            log.warn("Ride {} is completed but driver {} could not be released: {}",
                    saved.getId(), saved.getDriverId(), e.toString());
        }

        return ApiResponse.success(RideCode.RIDE_COMPLETED, "Ride completed", rideMapper.toResponse(saved));
    }

    private RouteSummary routeFor(Ride ride) {
        try {
            RouteResponse route = rideRemoteService.getRoute(
                    new RouteRequest(
                            ride.getPickupLat(),
                            ride.getPickupLng(),
                            ride.getDropoffLat(),
                            ride.getDropoffLng(),
                            ride.getRouteIndex()
                    )
            );
            return new RouteSummary(route.getRoute().getDistanceKm(), route.getRoute().getDurationMinutes());
        } catch (RuntimeException e) {
            double distanceKm = ride.getDistanceKm() != null ? ride.getDistanceKm() : 0.0;
            double durationMinutes = recordedDurationMinutes(ride);
            log.warn("Map service unavailable while completing ride {}; using the recorded {} km and {} minutes: {}",
                    ride.getId(), distanceKm, durationMinutes, e.toString());
            return new RouteSummary(distanceKm, durationMinutes);
        }
    }

    private static double recordedDurationMinutes(Ride ride) {
        if (ride.getStartedAt() == null || ride.getCompletedAt() == null) {
            return 0.0;
        }
        return Math.max(1.0, java.time.Duration.between(ride.getStartedAt(), ride.getCompletedAt()).toMinutes());
    }

    private record RouteSummary(double distanceKm, double durationMinutes) {
    }

    public ApiResponse<RideResponse> endEarly(UUID rideId, UUID callerId, EndEarlyRequest request) {

        Ride ride = findRide(rideId);
        requireAssignedDriver(ride, callerId);

        ride.endEarly(endReasonOf(request));

        double distanceKm = travelledDistanceKm(ride);
        double durationMinutes = recordedDurationMinutes(ride);

        Fare fare = fareCalculationService.calculate(ride, distanceKm, durationMinutes);
        if (fare.getTotalAmount().compareTo(minimumFare) < 0) {
            fare.setTotalAmount(minimumFare);
        }
        ride.setFare(fare);

        Ride saved = rideRepository.save(ride);

        rideEventOutboxRepository.save(RideEventOutbox.pending(RideEvent.completed(
                saved.getId(), saved.getRiderId(), saved.getDriverId(), fare.getTotalAmount(), fare.getCurrency())));

        try {
            rideRemoteService.finishDriverRide(ride.getDriverId());
        } catch (RuntimeException e) {
            log.warn("Ride {} was ended early but driver {} could not be released: {}",
                    saved.getId(), saved.getDriverId(), e.toString());
        }

        log.info("Ride {} ended early by the driver after {} km and {} minutes, reason {}",
                saved.getId(), distanceKm, durationMinutes, saved.getEndReason());

        return ApiResponse.success(RideCode.RIDE_COMPLETED, "Trip ended early", rideMapper.toResponse(saved));
    }

    private static final List<String> END_EARLY_REASONS =
            List.of("BREAKDOWN", "ROAD_CLOSED", "RIDER_REQUESTED", "OTHER");

    private static String endReasonOf(EndEarlyRequest request) {
        String reason = request == null || request.getReason() == null ? "" : request.getReason().trim().toUpperCase();
        return END_EARLY_REASONS.contains(reason) ? reason : "OTHER";
    }

    private double travelledDistanceKm(Ride ride) {
        List<TripBreadcrumb> points = tripBreadcrumbRepository.findByRideIdOrderByRecordedAtAsc(ride.getId());
        if (points.size() < 2) {
            return 0.0;
        }
        double km = 0.0;
        for (int i = 1; i < points.size(); i++) {
            km += haversineKm(points.get(i - 1).getLat(), points.get(i - 1).getLng(),
                    points.get(i).getLat(), points.get(i).getLng());
        }
        return km;
    }

    private static double haversineKm(double lat1, double lng1, double lat2, double lng2) {
        double earthRadiusKm = 6371.0088;
        double dLat = Math.toRadians(lat2 - lat1);
        double dLng = Math.toRadians(lng2 - lng1);
        double a = Math.sin(dLat / 2) * Math.sin(dLat / 2)
                + Math.cos(Math.toRadians(lat1)) * Math.cos(Math.toRadians(lat2))
                * Math.sin(dLng / 2) * Math.sin(dLng / 2);
        return earthRadiusKm * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    }


    public ApiResponse<RideResponse> cancelRide(UUID rideId, UUID callerId, CancelRideRequest request) {

        Ride ride = findRide(rideId);

        String actualRole;
        if (callerId.equals(ride.getRiderId())) {
            actualRole = "RIDER";
        } else if (callerId.equals(ride.getDriverId())) {
            actualRole = "DRIVER";
        } else {
            throw new ForbiddenRideAccessException("Not a participant of this ride");
        }

        ride.cancel(actualRole, request.getReason());
        if (ride.getAcceptedAt() != null && ride.getCancellation() != null) {
            ride.getCancellation().setCancellationFee(cancellationFee);
        }

        Ride saved = rideRepository.save(ride);

        dispatchService.closeAll(saved, com.ridehailing.rideservice.entity.DispatchOfferStatus.EXPIRED,
                "The rider cancelled this request");

        rideEventPublisher.publish(RideEvent.of(
                "RIDE_CANCELLED", saved.getId(), saved.getRiderId(), saved.getDriverId(), request.getReason()));

        return ApiResponse.success(RideCode.RIDE_CANCELLED, "Ride cancelled", rideMapper.toResponse(saved));
    }

    public ApiResponse<String> releaseDriverIfIdle(UUID driverId) {
        if (rideRepository.existsByDriverIdAndStatusIn(driverId, List.of(RideStatus.IN_PROGRESS))) {
            throw new InvalidRideStateException("You have a ride in progress");
        }
        rideRemoteService.releaseDriver(driverId);
        return ApiResponse.success(RideCode.DRIVER_STATUS_REFRESHED, "Driver status refreshed", "OK");
    }

    public ApiResponse<RideResponse> getRide(UUID rideId, UUID callerId) {

        Ride ride = rideRepository.findByIdWithDetails(rideId)
                .orElseThrow(() -> new RideNotFoundException("Ride not found"));

        if (!callerId.equals(ride.getRiderId()) && !callerId.equals(ride.getDriverId())) {
            throw new RideNotFoundException("Ride not found");
        }

        return ApiResponse.success(RideCode.RIDE_FOUND, "Ride found", rideMapper.toResponse(ride));
    }

    private static final org.springframework.data.domain.Pageable HISTORY_PAGE =
            org.springframework.data.domain.PageRequest.of(0, 100,
                    org.springframework.data.domain.Sort.by(org.springframework.data.domain.Sort.Direction.DESC, "requestedAt"));

    public ApiResponse<RideDriverCardResponse> getDriverCard(UUID rideId, UUID callerId) {

        Ride ride = rideRepository.findByIdWithDetails(rideId)
                .orElseThrow(() -> new RideNotFoundException("Ride not found"));

        if (!callerId.equals(ride.getRiderId()) && !callerId.equals(ride.getDriverId())) {
            throw new RideNotFoundException("Ride not found");
        }

        UUID driverId = ride.getDriverId();
        if (driverId == null) {
            throw new InvalidRideStateException("No driver has accepted this ride yet");
        }

        var driver = rideRemoteService.driverCard(driverId);
        var user = rideRemoteService.userCard(driverId);
        var vehicle = driver == null ? null : driver.getVehicle();
        boolean contactable = ride.getStatus() == RideStatus.ACCEPTED || ride.getStatus() == RideStatus.IN_PROGRESS;

        RideDriverCardResponse card = RideDriverCardResponse.builder()
                .driverId(driverId)
                .name(user == null ? null : user.getName())
                .phone(contactable && user != null ? user.getPhone() : null)
                .hasAvatar(user != null && user.isHasAvatar())
                .rating(driver == null ? null : driver.getRating())
                .totalRatings(driver == null ? null : driver.getTotalRatings())
                .totalRides(driver == null ? null : driver.getTotalRides())
                .vehicleType(vehicle == null || vehicle.getVehicleType() == null ? ride.getVehicleType() : vehicle.getVehicleType())
                .plateNumber(vehicle == null ? null : vehicle.getPlateNumber())
                .make(vehicle == null ? null : vehicle.getMake())
                .model(vehicle == null ? null : vehicle.getModel())
                .color(vehicle == null ? null : vehicle.getColor())
                .year(vehicle == null ? null : vehicle.getYear())
                .build();

        return ApiResponse.success(RideCode.RIDE_FOUND, "Driver card", card);
    }

    public ApiResponse<List<RideResponse>> getRiderHistory(UUID riderId) {

        List<RideResponse> rides = rideRepository.findByRiderId(riderId, HISTORY_PAGE)
                .stream()
                .map(rideMapper::toResponse)
                .toList();

        return ApiResponse.success(RideCode.RIDER_HISTORY, "Rider history", rides);
    }

    public ApiResponse<List<RideResponse>> getDriverHistory(UUID driverId) {

        List<RideResponse> rides = rideRepository.findByDriverId(driverId, HISTORY_PAGE)
                .stream()
                .map(rideMapper::toResponse)
                .toList();

        return ApiResponse.success(RideCode.DRIVER_HISTORY, "Driver history", rides);
    }

    public ApiResponse<List<RideResponse>> getPendingForDriver(UUID driverId) {

        List<RideResponse> rides = dispatchOfferRepository.findPendingRidesForDriver(driverId)
                .stream()
                .map(ride -> rideOfferDetailsService.withOfferDetails(ride, rideMapper.toResponse(ride)))
                .toList();

        return ApiResponse.success(RideCode.PENDING_OFFERS, "Pending ride offers", rides);
    }

    private void requireAssignedDriver(Ride ride, UUID callerId) {
        if (!callerId.equals(ride.getDriverId())) {
            throw new ForbiddenRideAccessException("Only the assigned driver can do this");
        }
    }

    private Ride findRide(UUID rideId) {
        return rideRepository.findById(rideId)
                .orElseThrow(() -> new RideNotFoundException("Ride not found"));
    }
}