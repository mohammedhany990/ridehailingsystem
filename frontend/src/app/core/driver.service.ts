import { Injectable, inject } from '@angular/core';
import { ApiService } from './api.service';
import { Observable } from 'rxjs';
import { Ride } from './models';

export type VehicleType = 'MOTO' | 'STANDARD' | 'COMFORT' | 'XL' | 'PREMIUM';

export interface NewVehicle {
  vehicleType: VehicleType;
  plateNumber: string;
  make: string;
  model: string;
  color: string;
  year: number;
}

export interface DriverVehicle {
  vehicleType: VehicleType;
  plateNumber: string;
  make: string;
  model: string;
  color: string;
  year: number;
}

export interface DriverProfile {
  id: string;
  // The API names it driverStatus (AVAILABLE / ON_RIDE / BUSY / OFFLINE). Reading `status` here
  // returned undefined and made every reload look like an off-duty driver.
  driverStatus: string;
  vehicle?: DriverVehicle | null;
}

@Injectable({ providedIn: 'root' })
export class DriverService {
  private api = inject(ApiService);

  createProfile(licenseNumber: string, vehicle?: NewVehicle): Observable<unknown> {
    return this.api.post('/api/drivers', { licenseNumber, vehicle });
  }

  createVehicle(vehicle: NewVehicle): Observable<unknown> {
    return this.api.post('/api/vehicles', vehicle);
  }

  updateVehicle(vehicle: Omit<NewVehicle, 'plateNumber'>): Observable<unknown> {
    return this.api.put('/api/vehicles/me', vehicle);
  }

  myProfile(): Observable<DriverProfile> {
    return this.api.get('/api/drivers/me');
  }

  releaseStaleRide(): Observable<unknown> {
    return this.api.post('/api/rides/driver/me/release', {});
  }

  goOnline(): Observable<unknown> {
    return this.api.put('/api/drivers/me/online', {});
  }

  goOffline(): Observable<unknown> {
    return this.api.put('/api/drivers/me/offline', {});
  }

  removeLocation(driverId: string): Observable<unknown> {
    return this.api.delete(`/api/location/${driverId}`);
  }

  updateLocation(driverId: string, lat: number, lng: number): Observable<unknown> {
    return this.api.post('/api/location/update', { driverId, latitude: lat, longitude: lng });
  }

  rides(driverId: string): Observable<Ride[]> {
    return this.api.get(`/api/rides/driver/${driverId}/history`);
  }

  pending(driverId: string): Observable<Ride[]> {
    return this.api.get(`/api/rides/driver/${driverId}/pending`);
  }

  offerFare(rideId: string, driverId: string, amount: number): Observable<unknown> {
    return this.api.post(`/api/rides/${rideId}/offers`, { driverId, amount });
  }

  accept(rideId: string, driverId: string): Observable<Ride> {
    return this.api.put(`/api/rides/${rideId}/accept`, { driverId });
  }

  cancel(rideId: string, reason: string): Observable<unknown> {
    return this.api.put(`/api/rides/${rideId}/cancel`, { cancelledBy: 'DRIVER', reason });
  }

  decline(rideId: string): Observable<unknown> {
    return this.api.put(`/api/rides/${rideId}/decline`, {});
  }

  start(rideId: string): Observable<Ride> {
    return this.api.put(`/api/rides/${rideId}/start`, {});
  }

  complete(rideId: string): Observable<Ride> {
    return this.api.put(`/api/rides/${rideId}/complete`, {});
  }

  endEarly(rideId: string, reason: string): Observable<Ride> {
    return this.api.put(`/api/rides/${rideId}/end-early`, { reason });
  }

  postBreadcrumb(rideId: string, lat: number, lng: number): Observable<unknown> {
    return this.api.post(`/api/rides/${rideId}/breadcrumbs`, { lat, lng });
  }

  earnings(): Observable<{ content: { amount: number; currency: string; status: string; createdAt: string }[] }> {
    return this.api.get('/api/payments/driver/me', { page: 0, size: 50 });
  }
}
