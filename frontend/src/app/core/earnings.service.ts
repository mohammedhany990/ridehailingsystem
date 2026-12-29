import { Injectable, inject } from '@angular/core';
import { ApiService } from './api.service';
import { Observable } from 'rxjs';

export interface DailyEarning {
  driverId: string;
  earningDate: string;
  totalAmount: number;
  rideCount: number;
  currency: string;
}

export interface EarningsPeriod {
  from: string;
  to: string;
}

export interface EarningsTotals {
  trips: number;
  grossEarnings: number;
  serviceFee: number;
  netEarnings: number;
  tips: number;
  bonuses: number;
  cashCollected: number;
  cardCollected: number;
  owedToDriver: number;
  onlineMinutes: number;
  cancelledTrips: number;
  averagePerTrip: number | null;
  averagePerHour: number | null;
  currency: string;
}

export interface EarningsDay {
  key: string;
  label?: string;
  trips: number;
  grossEarnings: number;
  netEarnings: number;
}

export interface EarningsMonth {
  key: string;
  label?: string;
  trips: number;
  grossEarnings: number;
  netEarnings: number;
  days: EarningsDay[];
}

export interface EarningsSummary {
  period: EarningsPeriod;
  currency: string;
  nextPayoutAt?: string | null;
  timeZone: string;
  asOf: string;
  totals: EarningsTotals;
  months: EarningsMonth[];
}

export interface EarningsTrip {
  id: string;
  startedAt: string;
  fromLabel: string;
  toLabel: string;
  distanceKm: number | null;
  durationMin: number | null;
  fare: number;
  tip: number;
  serviceFee: number;
  net: number;
  paymentMethod: string;
  currency?: string;
  pickupLat?: number | null;
  pickupLng?: number | null;
  dropoffLat?: number | null;
  dropoffLng?: number | null;
}

export interface EarningsTripPage {
  items: EarningsTrip[];
  page: number;
  size?: number;
  total: number;
  currency?: string;
}

@Injectable({ providedIn: 'root' })
export class EarningsService {
  private api = inject(ApiService);

  daily(): Observable<DailyEarning[]> {
    return this.api.get('/api/payments/earnings/me/daily');
  }

  summary(from?: string, to?: string): Observable<EarningsSummary> {
    const params: Record<string, string> = {};
    if (from && to) {
      params['from'] = from;
      params['to'] = to;
    }
    return this.api.get<EarningsSummary>('/api/earnings/summary', params);
  }

  trips(from: string, to: string, page = 0): Observable<EarningsTripPage> {
    return this.api.get<EarningsTripPage>('/api/earnings/trips', { from, to, page });
  }
}
