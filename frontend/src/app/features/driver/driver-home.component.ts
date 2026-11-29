import { AfterViewInit, Component, OnDestroy, OnInit, ViewChild, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Subscription, forkJoin, interval } from 'rxjs';
import { MapComponent } from '../../shared/map/map.component';
import { DriverService } from '../../core/driver.service';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { NotificationService } from '../../core/notification.service';
import { GOOD_ACCURACY_M, GeoPoint, GeoService, describeGeo, isBrave } from '../../core/geo.service';
import { Ride } from '../../core/models';
import { TPipe } from '../../shared/t.pipe';

type DriverStage = 'setup' | 'offline' | 'online' | 'request' | 'accepted' | 'in_progress' | 'completed';

@Component({
  selector: 'app-driver-home',
  standalone: true,
  imports: [MapComponent, ReactiveFormsModule, DecimalPipe, TPipe],
  template: `
    <app-map #map (tapped)="onMapTap($event)" />

    @if (errorMsg()) {
      <div class="err-banner" role="alert">{{ errorMsg() }}</div>
    }

    @if (stage() === 'setup') {
      <div class="sheet">
        <h2>Driver setup</h2>
        <p class="dim">One-time: add your license to start driving.</p>
        <form [formGroup]="setupForm" (ngSubmit)="createProfile()">
          <label for="lic">License number</label>
          <input id="lic" formControlName="licenseNumber" />
          <button class="cta" type="submit" [disabled]="setupForm.invalid">Continue</button>
        </form>
      </div>
    }

    @if (stage() === 'offline') {
      <div class="sheet center">
        <h2>You're offline</h2>
        <p class="dim">Go online to receive ride requests.</p>
        <button class="cta" type="button" (click)="goOnline()">Go online</button>
        @if (todayEarnings() > 0) {
          <p class="earnings">{{ todayEarnings() | number: '1.2-2' }} EGP earned</p>
        }
      </div>
    }

    @if (stage() === 'online') {
      <div class="pill"><span class="pulse"></span> Online · waiting for requests</div>
      <button class="offline-btn" type="button" data-testid="go-offline" (click)="goOffline()">Go offline</button>
    }

    @if (stage() === 'offline' || stage() === 'online') {
      <button type="button" class="locate-btn" data-testid="driver-locate" (click)="locate()" aria-label="Use my location">
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3.5"/><circle cx="12" cy="12" r="8"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3"/></svg>
      </button>
      @if (locMsg()) {
        <div class="loc-hint" [class.lower]="stage() === 'online'" role="status" data-testid="driver-loc-hint">
          {{ locMsg() | t }}
          @if (locMsg() === 'driver.locateSaved') {
            <button type="button" class="warn-link" (click)="locate(true)">{{ 'home.useBrowserLocation' | t }}</button>
          } @else {
            @if (locDiag()) { <small class="diag" data-testid="driver-loc-diag">{{ locDiag() }}</small> }
            @if (braveHint()) { <small class="diag">{{ 'home.locateBrave' | t }}</small> }
          }
        </div>
      }
    }

    @if (stage() === 'request') {
      <div class="sheet center request-card">
        <p class="kicker">New ride request</p>
        <h2>{{ activeRide()?.vehicleType }} ride</h2>
        @if (activeRide()?.proposedFare; as proposed) {
          <p class="proposed">{{ 'driver.proposedFare' | t }}: <strong>{{ proposed | number: '1.0-0' }} EGP</strong></p>
          <button class="cta" type="button" (click)="accept()">Accept {{ proposed | number: '1.0-0' }} EGP</button>
        } @else {
          <p class="dim">Tap accept to take this trip</p>
          <button class="cta" type="button" (click)="accept()">Accept</button>
        }
        <div class="counter-row">
          <input #offerAmount type="number" inputmode="decimal" min="1" [placeholder]="'driver.counterPlaceholder' | t" />
          <button class="offer-btn" type="button" (click)="sendOffer(offerAmount.value)">{{ 'driver.sendOffer' | t }}</button>
        </div>
        @if (offerSent()) {
          <p class="offer-sent">{{ 'driver.offerSent' | t }}</p>
        }
      </div>
    }

    @if (stage() === 'accepted' || stage() === 'in_progress') {
      <div class="sheet center">
        <h2>{{ stage() === 'accepted' ? 'Head to pickup' : 'Trip in progress' }}</h2>
        @if (stage() === 'accepted') {
          <button class="cta" type="button" (click)="startTrip()">Start trip</button>
        } @else {
          <button class="cta" type="button" (click)="completeTrip()">Complete trip</button>
        }
      </div>
    }

    @if (stage() === 'completed') {
      <div class="sheet center">
        <h2>Trip completed</h2>
        @if (activeRide()?.fare; as fare) {
          <p class="fare">{{ fare.totalAmount | number: '1.2-2' }} {{ fare.currency }}</p>
        }
        @if (rated()) {
          <p class="fare" data-testid="rated">{{ 'rate.thanks' | t }}</p>
        } @else {
          <div class="stars">
            @for (n of [1,2,3,4,5]; track n) {
              <button type="button" class="star" [class.on]="stars() >= n" [attr.aria-label]="n + ' star'" (click)="stars.set(n)">★</button>
            }
          </div>
          <button class="offer-btn" type="button" [disabled]="stars() === 0" (click)="submitRating()">{{ 'rate.submit' | t }}</button>
        }
        <button class="cta" type="button" (click)="backOnline()">Back online</button>
      </div>
    }
  `,
  styles: `
    .stars { display: flex; justify-content: center; gap: 6px; margin: 8px 0; }
    .star { background: none; border: none; font-size: 30px; color: var(--line); padding: 0 2px; line-height: 1; }
    .star.on { color: #f5b301; }
    .err-banner {
      position: absolute; top: calc(env(safe-area-inset-top, 0px) + 240px); left: 16px; right: 16px; z-index: 450;
      background: var(--bg-elev); border: 1px solid var(--danger); border-radius: var(--radius-md);
      padding: 11px 14px; font-size: 13px; box-shadow: var(--shadow-md); max-width: 520px; margin: 0 auto;
    }
    :host { display: block; position: absolute; inset: 0; }
    .sheet {
      position: absolute; bottom: 0; left: 0; right: 0; z-index: 400;
      background: var(--bg-elev); border: 1px solid var(--line); border-bottom: none;
      border-radius: var(--radius-xl) var(--radius-xl) 0 0;
      padding: 22px 20px calc(env(safe-area-inset-bottom, 0px) + 96px);
      box-shadow: var(--shadow-lg); animation: pop var(--dur-med) var(--ease-out);
    }
    .center { text-align: center; }
    .kicker { color: var(--brand-strong); font-weight: 700; font-size: 12.5px; letter-spacing: 0.08em; text-transform: uppercase; margin: 0 0 4px; }
    h2 { margin: 4px 0 10px; font-size: 19px; }
    .dim { color: var(--text-dim); font-size: 13.5px; margin: 0 0 12px; }
    label { display: block; text-align: start; font-size: 12.5px; font-weight: 600; color: var(--text-dim); margin: 0 0 6px 2px; }
    input {
      width: 100%; padding: 13px 15px; border-radius: var(--radius-md); margin-bottom: 14px;
      background: var(--bg); border: 1px solid var(--line); color: var(--text);
    }
    input:focus { outline: none; border-color: var(--brand); box-shadow: var(--ring); }
    .cta {
      width: 100%; padding: 15px; border: none; border-radius: var(--radius-md);
      background: linear-gradient(135deg, var(--brand), var(--brand-strong));
      color: #fff; font-weight: 700; font-size: 15px;
      box-shadow: 0 10px 26px rgba(79, 124, 255, 0.35);
      transition: transform var(--dur-fast) var(--ease-spring);
    }
    .cta:active:not(:disabled) { transform: scale(0.98); }
    .cta:disabled { opacity: 0.55; }
    .pill {
      position: absolute; top: calc(env(safe-area-inset-top, 0px) + 84px); left: 50%; transform: translateX(-50%);
      background: var(--bg-glass); backdrop-filter: blur(16px); border: 1px solid var(--line);
      border-radius: 30px; padding: 10px 20px; z-index: 400; display: flex; gap: 9px; align-items: center;
      font-size: 13.5px; font-weight: 600; box-shadow: var(--shadow-md); white-space: nowrap;
      animation: pop var(--dur-med) var(--ease-out);
    }
    .pulse { width: 9px; height: 9px; border-radius: 50%; background: var(--accent); animation: pulse-dot 1.4s infinite; }
    .fare { font-size: 32px; font-weight: 800; margin: 4px 0 14px; letter-spacing: -0.02em; }
    .locate-btn {
      position: absolute; right: 16px; top: calc(env(safe-area-inset-top, 0px) + 134px); z-index: 450;
      width: 48px; height: 48px; border-radius: 50%; display: grid; place-items: center;
      background: var(--bg-elev); color: var(--brand-strong); border: 1px solid var(--line); box-shadow: var(--shadow-md);
    }
    .loc-hint {
      position: absolute; z-index: 420; left: 16px; right: 80px; max-width: 420px; margin: 0 auto;
      top: calc(env(safe-area-inset-top, 0px) + 84px); text-align: center;
      background: var(--bg-elev); border: 1px solid var(--line); border-radius: var(--radius-md);
      padding: 9px 14px; font-size: 13px; box-shadow: var(--shadow-md);
    }
    .loc-hint.lower { top: calc(env(safe-area-inset-top, 0px) + 190px); }
    .diag { display: block; margin-top: 4px; color: var(--text-dim); font-size: 11.5px; }
    .warn-link { display: block; margin: 4px auto 0; padding: 6px 0; background: none; border: none; color: var(--brand-strong); font-weight: 700; font-size: 13px; cursor: pointer; }
    .offline-btn { position: absolute; top: calc(env(safe-area-inset-top, 0px) + 134px); left: 50%; transform: translateX(-50%); z-index: 500; border: 0; border-radius: 999px; padding: 8px 16px; background: var(--bg-card); color: var(--text); box-shadow: 0 6px 20px rgba(0,0,0,.25); font-weight: 600; cursor: pointer; min-height: 44px; }
    .earnings { color: var(--accent); font-weight: 700; margin: 12px 0 0; }
    .request-card { border-color: var(--brand); }
    .proposed { color: var(--text-dim); font-size: 14px; margin: 0 0 10px; }
    .proposed strong { color: var(--text); font-size: 17px; }
    .counter-row { display: flex; gap: 8px; margin-top: 10px; }
    .counter-row input { flex: 1; margin-bottom: 0; }
    .offer-btn {
      padding: 0 16px; border-radius: var(--radius-md); border: 1px solid var(--brand);
      background: var(--brand-soft); color: var(--brand-strong); font-weight: 700; white-space: nowrap;
      transition: transform var(--dur-fast) var(--ease-spring);
    }
    .offer-btn:active { transform: scale(0.95); }
    .offer-sent { color: var(--accent); font-size: 12.5px; font-weight: 700; margin: 10px 0 0; }
  `,
})
export class DriverHomeComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('map') map!: MapComponent;

  private driverService = inject(DriverService);
  private auth = inject(AuthService);
  private notifications = inject(NotificationService);
  private fb = inject(FormBuilder);

  readonly stage = signal<DriverStage>('offline');
  readonly activeRide = signal<Ride | null>(null);
  readonly todayEarnings = signal(0);

  setupForm = this.fb.nonNullable.group({
    licenseNumber: ['', [Validators.required, Validators.minLength(4)]],
  });

  private locationSub?: Subscription;
  private pollSub?: Subscription;
  private wsSub?: Subscription;
  private simLat = 30.0444;
  private simLng = 31.2357;
  private geoWatch?: number;
  private geo = inject(GeoService);
  readonly locMsg = signal('');
  readonly locDiag = signal('');
  readonly braveHint = signal(false);
  /** True once the user placed themselves on the map: browser guesses must not move the car afterwards. */
  private manual = false;

  ngAfterViewInit(): void {
    const saved = this.geo.saved();
    if (saved) {
      this.manual = true;
      this.placeDriver(saved);
      this.locMsg.set('driver.locateSaved');
    } else {
      this.map.setDriver(this.simLat, this.simLng);
      this.locMsg.set('driver.locating');
      this.fixFromBrowser();
    }
  }

  private placeDriver(p: GeoPoint, center = true): void {
    this.simLat = p.lat;
    this.simLng = p.lng;
    this.map.setDriver(p.lat, p.lng);
    if (center) this.map.centerOn(p.lat, p.lng);
    this.pushLocation();
  }

  private pushLocation(): void {
    const driverId = this.auth.currentUserId();
    if (driverId && this.stage() === 'online') {
      this.driverService.updateLocation(driverId, this.simLat, this.simLng).subscribe({ error: () => {} });
    }
  }

  private fixFromBrowser(): void {
    this.geo.bestFix().then((r) => {
      this.locMsg.set('driver.locateHint');
      this.locDiag.set(describeGeo(r));
      this.braveHint.set(isBrave() && (!r.ok || r.fix.accuracy > GOOD_ACCURACY_M));
      if (!r.ok || this.manual) return;
      if (r.fix.accuracy > GOOD_ACCURACY_M) {
        // Wi-Fi/IP guess (laptops have no GPS): show how vague it is instead of pretending it is exact.
        this.map.showAccuracy(r.fix.lat, r.fix.lng, r.fix.accuracy);
        return;
      }
      this.map.clearAccuracy();
      this.placeDriver(r.fix);
    });
  }

  locate(ignoreSaved = false): void {
    const saved = ignoreSaved ? null : this.geo.saved();
    if (saved) {
      this.manual = true;
      this.placeDriver(saved);
      this.locMsg.set('driver.locateSaved');
      this.locDiag.set('');
      this.braveHint.set(false);
      return;
    }
    if (ignoreSaved) this.geo.clear();
    this.manual = false;
    this.locMsg.set('driver.locating');
    this.fixFromBrowser();
  }

  onMapTap(point: GeoPoint): void {
    if (this.stage() !== 'offline' && this.stage() !== 'online') return;
    this.manual = true;
    this.geo.save(point);
    this.map.clearAccuracy();
    this.placeDriver(point, false);
    this.locDiag.set('');
    this.braveHint.set(false);
    this.locMsg.set('driver.locateSaved');
  }

  ngOnInit(): void {
    this.driverService.myProfile().subscribe({
      next: () => this.stage.set('offline'),
      error: (err) => this.stage.set(err?.status === 404 ? 'setup' : 'offline'),
    });
    this.driverService.earnings().subscribe({
      next: (page) => this.todayEarnings.set(
        page.content.filter((p) => p.status === 'SUCCEEDED').reduce((s, p) => s + p.amount, 0)),
      error: (e) => this.fail(e),
    });
  }

  createProfile(): void {
    if (this.setupForm.invalid) return;
    this.driverService.createProfile(this.setupForm.getRawValue().licenseNumber).subscribe({
      next: () => this.stage.set('offline'),
      error: (e) => this.fail(e),
    });
  }

  goOnline(): void {
    this.driverService.goOnline().subscribe({
      next: () => {
        this.stage.set('online');
        this.startLocationLoop();
        this.startRequestPolling();
      },
      error: (e) => this.fail(e),
    });
  }

  goOffline(): void {
    const driverId = this.auth.currentUserId();
    this.driverService.goOffline().subscribe({
      next: () => {
        this.locationSub?.unsubscribe();
        this.pollSub?.unsubscribe();
        this.wsSub?.unsubscribe();
        if (driverId) this.driverService.removeLocation(driverId).subscribe({ error: () => {} });
        this.stage.set('offline');
      },
      error: (e) => this.fail(e),
    });
  }

  private currentPosition(): { lat: number; lng: number } {
    return { lat: this.simLat, lng: this.simLng };
  }

  private startLocationLoop(): void {
    const driverId = this.auth.currentUserId();
    if (!driverId) return;
    if (navigator.geolocation) {
      this.geoWatch = navigator.geolocation.watchPosition(
        (pos) => {
          if (this.manual || pos.coords.accuracy > GOOD_ACCURACY_M) return;
          this.simLat = pos.coords.latitude;
          this.simLng = pos.coords.longitude;
        },
        () => {},
        { enableHighAccuracy: true },
      );
    }
    this.locationSub = interval(5000).subscribe(() => {
      const ride = this.activeRide();
      if (ride && (ride.status === 'ACCEPTED' || ride.status === 'IN_PROGRESS')) {
        const target = ride.status === 'ACCEPTED'
          ? { lat: ride.pickupLat, lng: ride.pickupLng }
          : { lat: ride.dropoffLat, lng: ride.dropoffLng };
        this.simLat += (target.lat - this.simLat) * 0.18;
        this.simLng += (target.lng - this.simLng) * 0.18;
      }
      const { lat, lng } = this.currentPosition();
      this.driverService.updateLocation(driverId, lat, lng).subscribe({ error: () => {} });
      this.map.setDriver(lat, lng);
      if (ride && (this.stage() === 'accepted' || this.stage() === 'in_progress')) {
        this.driverService.postBreadcrumb(ride.id, lat, lng).subscribe({ error: () => {} });
      }
    });
  }

  private startRequestPolling(): void {
    this.pollSub = interval(15000).subscribe(() => this.refreshRides());
    this.wsSub = this.notifications.incoming$.subscribe((n) => {
      if ([
        'RIDE_OFFERED',
        'RIDE_OFFER_CLOSED',
        'RIDE_CANCELLED',
        'FARE_COUNTERED',
        'FARE_OFFER_ACCEPTED',
        'FARE_OFFER_DECLINED',
      ].includes(n.type)) {
        this.refreshRides();
      }
    });
  }

  private refreshRides(): void {
    const driverId = this.auth.currentUserId();
    if (!driverId) return;
    forkJoin({
      history: this.driverService.rides(driverId),
      pending: this.driverService.pending(driverId),
    }).subscribe({
      next: ({ history, pending }) => {
        const active = history.find((r) => r.status === 'IN_PROGRESS' || r.status === 'ACCEPTED');
        if (active) {
          this.activeRide.set(active);
          this.showRide(active);
          this.stage.set(active.status === 'ACCEPTED' ? 'accepted' : 'in_progress');
          return;
        }
        const current = this.activeRide();
        if (this.stage() === 'online' && pending.length > 0) {
          this.activeRide.set(pending[0]);
          this.showRide(pending[0]);
          this.stage.set('request');
        } else if (this.stage() === 'request' && !pending.some((r) => r.id === current?.id)) {
          this.activeRide.set(null);
          this.stars.set(0);
          this.stage.set('online');
        }
      },
      error: () => {},
    });
  }

  private showRide(ride: Ride): void {
    this.map.setPickup(ride.pickupLat, ride.pickupLng);
    this.map.setDropoff(ride.dropoffLat, ride.dropoffLng);
    this.map.fitAll();
  }

  readonly offerSent = signal(false);
  readonly errorMsg = signal('');
  readonly stars = signal(0);
  readonly rated = signal(false);
  private api = inject(ApiService);

  submitRating(): void {
    const ride = this.activeRide();
    if (!ride || this.stars() === 0) return;
    this.api.post('/api/ratings', { rideId: ride.id, rateeId: ride.riderId, rateeType: 'RIDER', rating: this.stars() })
      .subscribe({ next: () => this.rated.set(true), error: (e) => this.fail(e) });
  }

  private fail(e: { error?: { message?: string } }): void {
    this.errorMsg.set(e?.error?.message ?? 'Something went wrong. Please try again.');
    setTimeout(() => this.errorMsg.set(''), 6000);
  }

  sendOffer(value: string): void {
    const ride = this.activeRide();
    const driverId = this.auth.currentUserId();
    const amount = Number(value);
    if (!ride || !driverId || !value || !Number.isFinite(amount) || amount <= 0) return;
    this.driverService.offerFare(ride.id, driverId, amount).subscribe({
      next: () => {
        this.offerSent.set(true);
        setTimeout(() => this.offerSent.set(false), 4000);
      },
      error: (e) => this.fail(e),
    });
  }

  accept(): void {
    const ride = this.activeRide();
    const driverId = this.auth.currentUserId();
    if (!ride || !driverId) return;
    this.driverService.accept(ride.id, driverId).subscribe({
      next: (updated) => {
        this.activeRide.set(updated);
        this.stage.set('accepted');
      },
      error: (e) => {
        this.fail(e);
        this.refreshRides();
      },
    });
  }

  startTrip(): void {
    const ride = this.activeRide();
    if (!ride) return;
    this.driverService.start(ride.id).subscribe({
      next: (updated) => {
        this.activeRide.set(updated);
        this.stage.set('in_progress');
      },
      error: (e) => this.fail(e),
    });
  }

  completeTrip(): void {
    const ride = this.activeRide();
    if (!ride) return;
    this.driverService.complete(ride.id).subscribe({
      next: (updated) => {
        this.activeRide.set(updated);
        this.stage.set('completed');
      },
      error: (e) => this.fail(e),
    });
  }

  backOnline(): void {
    this.activeRide.set(null);
    this.stars.set(0);
    this.rated.set(false);
    this.stage.set('online');
  }

  ngOnDestroy(): void {
    this.locationSub?.unsubscribe();
    this.pollSub?.unsubscribe();
    this.wsSub?.unsubscribe();
    if (this.geoWatch !== undefined) navigator.geolocation.clearWatch(this.geoWatch);
  }
}
