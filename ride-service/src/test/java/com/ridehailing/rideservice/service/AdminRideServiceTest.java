package com.ridehailing.rideservice.service;

import com.ridehailing.rideservice.dto.AdminActionOutcome;
import com.ridehailing.rideservice.entity.AdminAuditEntry;
import com.ridehailing.rideservice.entity.Fare;
import com.ridehailing.rideservice.entity.Ride;
import com.ridehailing.rideservice.entity.RideStatus;
import com.ridehailing.rideservice.exception.InvalidRideStateException;
import com.ridehailing.rideservice.kafka.RideEventPublisher;
import com.ridehailing.rideservice.repository.AdminAuditRepository;
import com.ridehailing.rideservice.repository.RideRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.test.util.ReflectionTestUtils;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AdminRideServiceTest {

    @Mock
    private RideRepository rideRepository;
    @Mock
    private AdminAuditRepository auditRepository;
    @Mock
    private AdminAuditService auditService;
    @Mock
    private DispatchService dispatchService;
    @Mock
    private RideRemoteService rideRemoteService;
    @Mock
    private RideEventPublisher rideEventPublisher;

    private AdminRideService service;

    private final Jwt adminJwt = Jwt.withTokenValue("token")
            .header("alg", "HS256")
            .subject("admin@ryde.local")
            .claim("userId", UUID.randomUUID().toString())
            .claim("role", "ADMIN")
            .build();

    @BeforeEach
    void setUp() {
        service = new AdminRideService(rideRepository, auditRepository, auditService, dispatchService,
                rideRemoteService, rideEventPublisher);
        ReflectionTestUtils.setField(service, "minimumFare", new BigDecimal("35.00"));
        ReflectionTestUtils.setField(service, "currency", "EGP");
        lenient().when(auditService.record(any(), anyString(), anyString(), anyString(), anyString(), any()))
                .thenReturn(AdminAuditEntry.builder()
                        .id(UUID.randomUUID())
                        .actorId(UUID.randomUUID())
                        .actorEmail("admin@ryde.local")
                        .actorRole("ADMIN")
                        .action("RIDE_FORCE_COMPLETE")
                        .targetType("RIDE")
                        .targetId(UUID.randomUUID().toString())
                        .reason("stuck")
                        .createdAt(Instant.now())
                        .build());
    }

    private Ride ride(RideStatus status) {
        Ride ride = Ride.builder()
                .id(UUID.randomUUID())
                .riderId(UUID.randomUUID())
                .driverId(UUID.randomUUID())
                .status(status)
                .vehicleType("STANDARD")
                .pickupLat(30.0).pickupLng(31.0)
                .dropoffLat(30.2).dropoffLng(31.2)
                .estimatedFare(new BigDecimal("60.00"))
                .distanceKm(4.5)
                .requestedAt(Instant.now().minusSeconds(1800))
                .build();
        if (status == RideStatus.IN_PROGRESS) {
            ride.setAcceptedAt(Instant.now().minusSeconds(900));
            ride.setStartedAt(Instant.now().minusSeconds(600));
        }
        return ride;
    }

    @Test
    void forceCompleteOnlyWorksOnRideInProgress() {
        Ride requested = ride(RideStatus.REQUESTED);
        when(rideRepository.findByIdWithDetails(requested.getId())).thenReturn(Optional.of(requested));

        assertThatThrownBy(() -> service.forceComplete(requested.getId(), adminJwt, "stuck"))
                .isInstanceOf(InvalidRideStateException.class);
        verify(rideRepository, never()).save(any());
    }

    @Test
    void forceCompleteClosesTheRideFreesTheDriverAndRecordsTheReason() {
        Ride inProgress = ride(RideStatus.IN_PROGRESS);
        when(rideRepository.findByIdWithDetails(inProgress.getId())).thenReturn(Optional.of(inProgress));
        when(rideRepository.save(any(Ride.class))).thenAnswer(invocation -> invocation.getArgument(0));

        AdminActionOutcome outcome = service.forceComplete(inProgress.getId(), adminJwt, "  passenger left, driver stuck  ");

        assertThat(inProgress.getStatus()).isEqualTo(RideStatus.COMPLETED);
        assertThat(inProgress.getCompletedAt()).isNotNull();
        assertThat(inProgress.getActiveDriverKey()).isNull();
        assertThat(inProgress.getFare()).isNotNull();
        assertThat(inProgress.getFare().getTotalAmount()).isEqualByComparingTo("60.00");
        assertThat(outcome.ride().status()).isEqualTo(RideStatus.COMPLETED);
        verify(rideRemoteService).finishDriverRide(inProgress.getDriverId());
        verify(rideEventPublisher).publish(any());
        ArgumentCaptor<String> reason = ArgumentCaptor.forClass(String.class);
        verify(auditService).record(any(), eq("RIDE_FORCE_COMPLETE"), eq("RIDE"),
                eq(inProgress.getId().toString()), reason.capture(), any());
        assertThat(reason.getValue()).isEqualTo("passenger left, driver stuck");
    }

    @Test
    void forceCompleteNeverPricesBelowTheMinimumFare() {
        Ride inProgress = ride(RideStatus.IN_PROGRESS);
        inProgress.setEstimatedFare(new BigDecimal("12.00"));
        when(rideRepository.findByIdWithDetails(inProgress.getId())).thenReturn(Optional.of(inProgress));
        when(rideRepository.save(any(Ride.class))).thenAnswer(invocation -> invocation.getArgument(0));

        service.forceComplete(inProgress.getId(), adminJwt, "fare was never computed");

        assertThat(inProgress.getFare().getTotalAmount()).isEqualByComparingTo("35.00");
        assertThat(inProgress.getFare().getCurrency()).isEqualTo("EGP");
    }

    @Test
    void forceCompleteKeepsAnExistingFare() {
        Ride inProgress = ride(RideStatus.IN_PROGRESS);
        inProgress.setFare(Fare.builder()
                .ride(inProgress)
                .baseFare(new BigDecimal("50.00"))
                .distanceKm(new BigDecimal("5.0"))
                .surgeMultiplier(BigDecimal.ONE)
                .totalAmount(new BigDecimal("55.00"))
                .currency("EGP")
                .calculatedAt(Instant.now())
                .build());
        when(rideRepository.findByIdWithDetails(inProgress.getId())).thenReturn(Optional.of(inProgress));
        when(rideRepository.save(any(Ride.class))).thenAnswer(invocation -> invocation.getArgument(0));

        service.forceComplete(inProgress.getId(), adminJwt, "fare already there");

        assertThat(inProgress.getFare().getTotalAmount()).isEqualByComparingTo("55.00");
    }

    @Test
    void forceCancelClosesAnActiveRideWithoutChargingAFee() {
        Ride inProgress = ride(RideStatus.IN_PROGRESS);
        when(rideRepository.findByIdWithDetails(inProgress.getId())).thenReturn(Optional.of(inProgress));
        when(rideRepository.save(any(Ride.class))).thenAnswer(invocation -> invocation.getArgument(0));

        service.forceCancel(inProgress.getId(), adminJwt, "driver phone died");

        assertThat(inProgress.getStatus()).isEqualTo(RideStatus.CANCELLED);
        assertThat(inProgress.getCancellation()).isNotNull();
        assertThat(inProgress.getCancellation().getCancelledBy()).isEqualTo("ADMIN");
        assertThat(inProgress.getCancellation().getReason()).isEqualTo("driver phone died");
        assertThat(inProgress.getCancellation().getCancellationFee()).isNull();
        verify(rideRemoteService).releaseDriver(inProgress.getDriverId());
        verify(dispatchService).closeAll(eq(inProgress), any(), anyString());
        verify(auditService).record(any(), eq("RIDE_FORCE_CANCEL"), eq("RIDE"),
                eq(inProgress.getId().toString()), anyString(), any());
    }

    @Test
    void forceCancelRefusesAFinishedRide() {
        Ride completed = ride(RideStatus.COMPLETED);
        when(rideRepository.findByIdWithDetails(completed.getId())).thenReturn(Optional.of(completed));

        assertThatThrownBy(() -> service.forceCancel(completed.getId(), adminJwt, "too late"))
                .isInstanceOf(InvalidRideStateException.class);
    }

    @Test
    void releasingADriverReportsTheRideThatStillHoldsHim() {
        UUID driverId = UUID.randomUUID();
        Ride stuck = ride(RideStatus.IN_PROGRESS);
        stuck.setDriverId(driverId);
        when(rideRepository.findFirstByDriverIdAndStatusOrderByRequestedAtDesc(driverId, RideStatus.IN_PROGRESS))
                .thenReturn(Optional.of(stuck));

        AdminActionOutcome outcome = service.releaseDriver(driverId, adminJwt, "stuck after payment");

        assertThat(outcome.openRideId()).isEqualTo(stuck.getId());
        verify(rideRemoteService).releaseDriver(driverId);
        verify(auditService).record(any(), eq("DRIVER_RELEASED"), eq("DRIVER"),
                eq(driverId.toString()), anyString(), any());
    }
}
