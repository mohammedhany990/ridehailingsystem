package com.ridehailing.userservice.repository;

import com.ridehailing.userservice.entity.Vehicle;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Optional;
import java.util.UUID;

@Repository
public interface VehicleRepository extends JpaRepository<Vehicle, UUID> {

    boolean existsByPlateNumber(String plateNumber);

    Optional<Vehicle> findByDriverProfile_UserId(UUID userId);

    @org.springframework.data.jpa.repository.Query("""
        SELECT v.driverProfile.userId AS userId, v.vehicleType AS vehicleType
        FROM Vehicle v
        WHERE v.driverProfile.userId IN :userIds
    """)
    java.util.List<DriverVehicleTypeView> findVehicleTypesByUserIds(
            @org.springframework.data.repository.query.Param("userIds") java.util.Collection<UUID> userIds);

    interface DriverVehicleTypeView {
        UUID getUserId();
        com.ridehailing.userservice.entity.VehicleType getVehicleType();
    }
}
