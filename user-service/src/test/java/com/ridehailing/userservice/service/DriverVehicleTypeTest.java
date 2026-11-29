package com.ridehailing.userservice.service;

import com.ridehailing.userservice.dto.CreateDriverRequest;
import com.ridehailing.userservice.dto.CreateVehicleRequest;
import com.ridehailing.userservice.entity.DriverProfile;
import com.ridehailing.userservice.entity.DriverStatus;
import com.ridehailing.userservice.entity.Vehicle;
import com.ridehailing.userservice.entity.VehicleType;
import com.ridehailing.userservice.exception.InvalidDriverStateException;
import com.ridehailing.userservice.exception.PlateNumberAlreadyExistsException;
import com.ridehailing.userservice.repository.DriverProfileRepository;
import com.ridehailing.userservice.repository.VehicleRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class DriverVehicleTypeTest {

    @Mock DriverProfileRepository driverProfileRepository;
    @Mock VehicleRepository vehicleRepository;
    @InjectMocks DriverProfileService service;

    private static CreateVehicleRequest vehicle(VehicleType type, String plate) {
        return CreateVehicleRequest.builder()
                .vehicleType(type).plateNumber(plate).make("Honda").model("CG").color("Red").year(2022).build();
    }

    @Test
    void registrationStoresTheVehicleTypeWithTheProfile() {
        UUID user = UUID.randomUUID();
        when(driverProfileRepository.existsByUserId(user)).thenReturn(false);
        when(driverProfileRepository.existsByLicenseNumber("LIC-1")).thenReturn(false);
        when(vehicleRepository.existsByPlateNumber("ABC123")).thenReturn(false);
        when(driverProfileRepository.save(any(DriverProfile.class))).thenAnswer(i -> i.getArgument(0));
        when(vehicleRepository.save(any(Vehicle.class))).thenAnswer(i -> i.getArgument(0));

        service.registerDriverProfile(user, CreateDriverRequest.builder()
                .licenseNumber("LIC-1").vehicle(vehicle(VehicleType.MOTO, "ABC123")).build());

        org.mockito.ArgumentCaptor<Vehicle> captor = org.mockito.ArgumentCaptor.forClass(Vehicle.class);
        verify(vehicleRepository).save(captor.capture());
        assertThat(captor.getValue().getVehicleType()).isEqualTo(VehicleType.MOTO);
        assertThat(captor.getValue().getPlateNumber()).isEqualTo("ABC123");
    }

    @Test
    void duplicatePlateRejectsRegistrationBeforeSaving() {
        UUID user = UUID.randomUUID();
        when(vehicleRepository.existsByPlateNumber("ABC123")).thenReturn(true);

        assertThatThrownBy(() -> service.registerDriverProfile(user, CreateDriverRequest.builder()
                .licenseNumber("LIC-2").vehicle(vehicle(VehicleType.XL, "ABC123")).build()))
                .isInstanceOf(PlateNumberAlreadyExistsException.class);
        verify(driverProfileRepository, never()).save(any());
    }

    @Test
    void driverWithoutVehicleCannotGoOnline() {
        UUID user = UUID.randomUUID();
        DriverProfile profile = DriverProfile.builder().userId(user).licenseNumber("L").status(DriverStatus.OFFLINE).build();
        when(driverProfileRepository.findByUserId(user)).thenReturn(Optional.of(profile));

        assertThatThrownBy(() -> service.goOnline(user)).isInstanceOf(InvalidDriverStateException.class);
        assertThat(profile.getStatus()).isEqualTo(DriverStatus.OFFLINE);
    }

    @Test
    void vehicleTypesAreReturnedByDriverId() {
        UUID a = UUID.randomUUID();
        VehicleRepository.DriverVehicleTypeView view = new VehicleRepository.DriverVehicleTypeView() {
            public UUID getUserId() { return a; }
            public VehicleType getVehicleType() { return VehicleType.COMFORT; }
        };
        when(vehicleRepository.findVehicleTypesByUserIds(List.of(a))).thenReturn(List.of(view));

        assertThat(service.vehicleTypesFor(List.of(a))).isEqualTo(Map.of(a.toString(), "COMFORT"));
        assertThat(service.vehicleTypesFor(List.of())).isEmpty();
    }
}
