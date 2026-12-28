import { Injectable, inject } from '@angular/core';
import { ApiService } from './api.service';
import { Observable } from 'rxjs';
import { RideStatus } from './models';

export interface UserStats {
  totalUsers: number;
  riders: number;
  drivers: number;
  admins: number;
  activeUsers: number;
}

export interface RideStats {
  totalRides: number;
  ridesToday: number;
  activeRides: number;
  ridesByStatus: Record<string, number>;
}

export interface PaymentStats {
  totalPayments: number;
  succeededPayments: number;
  failedPayments: number;
  totalRevenue: number;
  revenueToday: number;
  currency: string;
}

export interface AdminPage<T> {
  items: T[];
  total: number;
  page: number;
  size: number;
}

export interface AdminRideRow {
  id: string;
  status: RideStatus;
  vehicleType: string;
  riderId: string;
  driverId: string | null;
  pickupLat: number;
  pickupLng: number;
  dropoffLat: number;
  dropoffLng: number;
  requestedAt: string;
  acceptedAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  distanceKm: number | null;
  estimatedFare: number | null;
  fareTotal: number | null;
  currency: string | null;
  cancellationReason: string | null;
  cancelledBy: string | null;
  cancellationFee: number | null;
}

export interface AdminTimelineStep {
  status: string;
  at: string | null;
  actor: string | null;
  note: string | null;
}

export interface AdminAuditRow {
  id: string;
  actorId: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  reason: string;
  details: string | null;
  createdAt: string;
}

export interface AdminRideDetail {
  ride: AdminRideRow;
  proposedFare: number | null;
  negotiatedAmount: number | null;
  routeIndex: number | null;
  promoCode: string | null;
  timeline: AdminTimelineStep[];
  adminActions: AdminAuditRow[];
}

export interface AdminActionOutcome {
  ride: AdminRideRow | null;
  audit: AdminAuditRow;
  openRideId: string | null;
}

export interface AdminDriverProfile {
  id: string;
  userId: string;
  licenseNumber: string;
  driverStatus: string;
  rating: number | null;
  totalRatings: number | null;
  totalRides: number | null;
  createdAt: string;
  vehicle: {
    vehicleType: string;
    plateNumber: string;
    make: string;
    model: string;
    color: string;
    year: number | null;
  } | null;
}

export interface AdminUserRow {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: string;
  enabled: boolean;
  rating: number | null;
  suspended: boolean;
  suspensionReason: string | null;
  createdAt: string;
}

export interface AdminUserPage {
  items: AdminUserRow[];
  total: number;
  page: number;
  size: number;
}

export interface AdminPayment {
  id: string;
  rideId: string;
  riderId: string;
  driverId: string | null;
  amount: number;
  currency: string;
  status: string;
  createdAt: string;
}

export interface RideQuery {
  status?: string;
  from?: string;
  to?: string;
  driverId?: string;
  riderId?: string;
  q?: string;
  page?: number;
  size?: number;
}

@Injectable({ providedIn: 'root' })
export class AdminService {
  private api = inject(ApiService);

  userStats(): Observable<UserStats> {
    return this.api.get('/api/auth/admin/stats');
  }

  rideStats(): Observable<RideStats> {
    return this.api.get('/api/rides/admin/stats');
  }

  paymentStats(): Observable<PaymentStats> {
    return this.api.get('/api/payments/admin/stats');
  }

  rides(query: RideQuery): Observable<AdminPage<AdminRideRow>> {
    return this.api.get('/api/rides/admin/rides', clean({ ...query }));
  }

  ride(rideId: string): Observable<AdminRideDetail> {
    return this.api.get(`/api/rides/admin/rides/${rideId}`);
  }

  forceComplete(rideId: string, reason: string): Observable<AdminActionOutcome> {
    return this.api.post(`/api/rides/admin/rides/${rideId}/force-complete`, { reason });
  }

  forceCancel(rideId: string, reason: string): Observable<AdminActionOutcome> {
    return this.api.post(`/api/rides/admin/rides/${rideId}/force-cancel`, { reason });
  }

  releaseDriver(driverId: string, reason: string): Observable<AdminActionOutcome> {
    return this.api.post(`/api/rides/admin/drivers/${driverId}/release`, { reason });
  }

  audit(params: { action?: string; targetType?: string; targetId?: string; page?: number; size?: number }): Observable<AdminPage<AdminAuditRow>> {
    return this.api.get('/api/rides/admin/audit', clean(params));
  }

  users(params: { q?: string; role?: string; page?: number; size?: number }): Observable<AdminUserPage> {
    return this.api.get('/api/auth/admin/users', clean(params));
  }

  user(userId: string): Observable<AdminUserRow> {
    return this.api.get(`/api/auth/admin/users/${userId}`);
  }

  usersByIds(ids: string[]): Observable<AdminUserRow[]> {
    const wanted = ids.filter((id) => !!id);
    if (wanted.length === 0) return new Observable((subscriber) => { subscriber.next([]); subscriber.complete(); });
    return this.api.get('/api/auth/admin/users/lookup', { ids: wanted.join(',') });
  }

  suspendUser(userId: string, reason: string): Observable<AdminUserRow> {
    return this.api.post('/api/auth/admin/users/' + userId + '/suspend', { reason });
  }

  reinstateUser(userId: string, reason: string): Observable<AdminUserRow> {
    return this.api.post('/api/auth/admin/users/' + userId + '/reinstate', { reason });
  }

  accountAudit(targetType: string, targetId: string): Observable<AdminPage<AdminAuditRow>> {
    return this.api.get('/api/auth/admin/audit', { targetType, targetId, size: 50 });
  }

  driverProfile(userId: string): Observable<AdminDriverProfile | null> {
    return this.api.get('/api/drivers/admin/' + userId);
  }

  paymentForRide(rideId: string): Observable<AdminPayment | null> {
    return this.api.get(`/api/payments/admin/ride/${rideId}`);
  }
}

function clean(params: Record<string, unknown>): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') out[key] = value as string | number;
  }
  return out;
}
