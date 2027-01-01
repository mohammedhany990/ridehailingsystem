import { Component, HostListener, OnInit, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { RideService } from '../../core/ride.service';
import { AuthService } from '../../core/auth.service';
import { DriverService } from '../../core/driver.service';
import { Ride } from '../../core/models';
import { LDatePipe } from '../../shared/ldate.pipe';
import { TPipe } from '../../shared/t.pipe';
import { CurPipe } from '../../shared/cur.pipe';

@Component({
  selector: 'app-history',
  standalone: true,
  imports: [CurPipe, DecimalPipe, RouterLink, TPipe, LDatePipe],
  template: `
    <div class="page">
      <h1>{{ 'trip.history' | t }}</h1>
      @if (loading()) {
        <p class="dim">{{ 'common.loading' | t }}…</p>
      } @else if (failed()) {
        <div class="empty" data-testid="history-error">
          <p>{{ 'trip.loadFailed' | t }}</p>
          <button type="button" class="cta" data-testid="history-retry" (click)="reload()">{{ 'common.retry' | t }}</button>
        </div>
      } @else if (rides().length === 0) {
        <div class="empty" data-testid="history-empty">
          <p>{{ 'trip.empty' | t }}</p>
          <a class="cta" routerLink="/">{{ 'trip.emptyCta' | t }}</a>
        </div>
      } @else {
        <div class="list">
          @for (ride of rides(); track ride.id) {
            <a class="ride-card" [routerLink]="['/trips', ride.id, 'replay']">
              <div class="row">
                <span class="status" [attr.data-status]="ride.status">{{ ('status.' + ride.status) | t }}</span>
                <span class="date">{{ ride.requestedAt | ldate: 'dateTime' : true }}</span>
              </div>
              <div class="route" data-testid="history-route">
                <span class="stop">{{ ride.pickupAddress || ('home.pickup' | t) }}</span>
                <span class="arrow" aria-hidden="true">→</span>
                <span class="stop">{{ ride.dropoffAddress || ('home.tripDropoff' | t) }}</span>
              </div>
              <div class="row">
                <span class="tier">{{ ('tier.' + ride.vehicleType + '.label') | t }}</span>
                @if (ride.fare) {
                  <span class="fare">{{ ride.fare.totalAmount | number: '1.2-2' }} {{ ride.fare.currency | cur }}</span>
                }
              </div>
              @if (ride.endedEarly) {
                <div class="row">
                  <span class="ended" data-testid="history-ended-early">{{ 'trip.endedEarly' | t }}: {{ endReasonKey(ride) | t }}</span>
                </div>
              }
            </a>
          }
        </div>
      }
    </div>
  `,
  styles: `
    .page {
      padding: calc(env(safe-area-inset-top, 0px) + 76px) 18px 110px;
      max-width: 640px; margin: 0 auto; animation: fade-up var(--dur-med) var(--ease-out);
    }
    h1 { font-size: 24px; letter-spacing: -0.02em; margin: 0 0 18px; }
    .dim { color: var(--text-dim); }
    .empty {
      border: 1px dashed var(--line); border-radius: var(--radius-lg);
      padding: 42px 20px; text-align: center; color: var(--text-dim);
    }
    .list { display: flex; flex-direction: column; gap: 10px; }
    .ride-card {
      display: block; background: var(--bg-card); border: 1px solid var(--line);
      border-radius: var(--radius-md); padding: 14px 16px; text-decoration: none; color: var(--text);
      transition: transform var(--dur-fast) var(--ease-spring), border-color var(--dur-fast);
    }
    .ride-card:hover { border-color: var(--brand); }
    .ride-card:active { transform: scale(0.985); }
    .row { display: flex; justify-content: space-between; align-items: center; padding: 2px 0; }
    .status { font-size: 11.5px; font-weight: 700; letter-spacing: 0.04em; padding: 3px 10px; border-radius: 20px; }
    .status[data-status='COMPLETED'] { background: var(--accent-soft); color: var(--accent); }
    .status[data-status='CANCELLED'] { background: var(--danger-soft); color: var(--danger); }
    .status[data-status='REQUESTED'], .status[data-status='ACCEPTED'], .status[data-status='IN_PROGRESS'] {
      background: var(--brand-soft); color: var(--brand-strong);
    }
    .date { color: var(--text-faint); font-size: 12.5px; }
    .tier { color: var(--text-dim); font-size: 13px; font-weight: 600; }
    .fare { font-weight: 700; font-size: 14.5px; }
    .ended { color: var(--warn); font-size: 12.5px; font-weight: 700; }
    .route { display: flex; align-items: baseline; gap: 8px; padding: 4px 0 6px; font-size: 13.5px; color: var(--text-dim); }
    .route .stop { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 46%; }
    .route .arrow { color: var(--text-faint); flex: 0 0 auto; }
    .empty .cta { display: inline-block; margin-top: 12px; }
  `,
})
export class HistoryComponent implements OnInit {
  private rideService = inject(RideService);
  private auth = inject(AuthService);
  private driverService = inject(DriverService);
  readonly rides = signal<Ride[]>([]);

  endReasonKey(ride: Ride): string {
    const reason = ride.endReason;
    return reason === 'BREAKDOWN' ? 'drv.endBreakdown'
      : reason === 'ROAD_CLOSED' ? 'drv.endRoadClosed'
      : reason === 'RIDER_REQUESTED' ? 'drv.endRiderAsked'
      : 'drv.endOther';
  }
  readonly loading = signal(true);

  readonly failed = signal(false);

  ngOnInit(): void {
    this.reload();
  }

  /**
   * Coming back to the tab after a trip completed must not need a reload: browsers throttle timers
   * and can suspend the socket while the tab is in the background, so the list is re-read on return.
   */
  @HostListener('document:visibilitychange')
  onVisible(): void {
    if (document.visibilityState === 'visible' && !this.loading()) this.refreshQuietly();
  }

  private refreshQuietly(): void {
    const driverId = this.auth.currentUserId();
    const source = this.auth.currentRole() === 'DRIVER' && driverId
      ? this.driverService.rides(driverId)
      : this.rideService.riderHistory();
    source.subscribe({ next: (rides) => this.rides.set(rides), error: () => {} });
  }

  reload(): void {
    this.loading.set(true);
    this.failed.set(false);
    const driverId = this.auth.currentUserId();
    const source = this.auth.currentRole() === 'DRIVER' && driverId
      ? this.driverService.rides(driverId)
      : this.rideService.riderHistory();
    source.subscribe({
      next: (rides) => {
        this.rides.set(rides);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.failed.set(true);
      },
    });
  }
}
