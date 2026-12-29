import { Injectable, inject } from '@angular/core';
import { ApiService } from './api.service';
import { Observable } from 'rxjs';
import { ChargeResponse, DriverCard, FareEstimate, FareOffer, Payment, PaymentConfig, Receipt, Ride, RouteInfo, Trail } from './models';

export interface RideRequestBody {
  pickupLat: number;
  pickupLng: number;
  dropoffLat: number;
  dropoffLng: number;
  pickupAddress?: string;
  dropoffAddress?: string;
  pickupAddressLanguage?: string;
  dropoffAddressLanguage?: string;
  tripDurationMinutes?: number;
  vehicleType: string;
  searchRadiusKm?: number;
  proposedFare?: number;
  routeIndex?: number;
  estimatedFare?: number;
  distanceKm?: number;
  promoCode?: string;
}

@Injectable({ providedIn: 'root' })
export class RideService {
  private api = inject(ApiService);

  estimate(body: {
    pickupLat: number; pickupLng: number; dropoffLat: number; dropoffLng: number;
    vehicleType: string; distanceKm?: number; durationMin?: number; promoCode?: string;
  }): Observable<FareEstimate> {
    return this.api.post('/api/pricing/estimate', body);
  }

  validatePromo(code: string): Observable<{ code: string; valid: boolean; discountType: string; discountValue: number }> {
    return this.api.post('/api/pricing/promo/validate', { code });
  }

  route(pickupLat: number, pickupLng: number, dropoffLat: number, dropoffLng: number, routeIndex?: number | null): Observable<{ route: RouteInfo; routes?: RouteInfo[]; selectedIndex?: number }> {
    return this.api.postUnwrapped('/api/maps/route', { pickupLat, pickupLng, dropoffLat, dropoffLng, routeIndex: routeIndex ?? undefined });
  }

  request(body: RideRequestBody): Observable<Ride> {
    return this.api.post('/api/rides/request', body);
  }

  cancel(rideId: string, reason: string): Observable<Ride> {
    return this.api.put(`/api/rides/${rideId}/cancel`, { cancelledBy: 'RIDER', reason });
  }

  get(rideId: string): Observable<Ride> {
    return this.api.get(`/api/rides/${rideId}`);
  }

  driverCard(rideId: string): Observable<DriverCard> {
    return this.api.get(`/api/rides/${rideId}/driver`);
  }

  riderHistory(): Observable<Ride[]> {
    return this.api.get('/api/rides/rider/history');
  }

  trail(rideId: string): Observable<Trail> {
    return this.api.get(`/api/rides/${rideId}/trail`);
  }

  offers(rideId: string): Observable<FareOffer[]> {
    return this.api.get(`/api/rides/${rideId}/offers`);
  }

  acceptOffer(rideId: string, offerId: string): Observable<FareOffer> {
    return this.api.put(`/api/rides/${rideId}/offers/${offerId}/accept`, {});
  }

  declineOffer(rideId: string, offerId: string): Observable<FareOffer> {
    return this.api.put(`/api/rides/${rideId}/offers/${offerId}/decline`, {});
  }

  updateProposedFare(rideId: string, amount: number): Observable<unknown> {
    return this.api.put(`/api/rides/${rideId}/proposed-fare`, { amount });
  }

  receipt(rideId: string): Observable<Receipt> {
    return this.api.get(`/api/payments/ride/${rideId}/receipt`);
  }

  myPayments(): Observable<{ content: { id: string; rideId: string }[] }> {
    return this.api.get('/api/payments/me', { page: 0, size: 50 });
  }

  unsettledPayments(): Observable<Payment[]> {
    return this.api.get<Payment[]>('/api/payments/me/unsettled');
  }

  charge(paymentId: string): Observable<ChargeResponse> {
    return this.api.post<ChargeResponse>(`/api/payments/${paymentId}/charge`, {});
  }

  paymentConfig(): Observable<PaymentConfig> {
    return this.api.get<PaymentConfig>('/api/payments/config');
  }

  getPayment(paymentId: string): Observable<Payment> {
    return this.api.get<Payment>(`/api/payments/${paymentId}`);
  }

  refreshPaymentStatus(paymentId: string): Observable<Payment> {
    return this.api.post<Payment>(`/api/payments/${paymentId}/refresh-status`, {});
  }

  confirmSimulated(paymentId: string): Observable<unknown> {
    return this.api.post(`/api/payments/${paymentId}/confirm-simulated`, {});
  }
}
