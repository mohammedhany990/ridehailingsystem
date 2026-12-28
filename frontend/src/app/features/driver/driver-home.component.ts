import { AfterViewInit, Component, OnDestroy, OnInit, ViewChild, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Subscription, forkJoin, interval } from 'rxjs';
import { MapComponent } from '../../shared/map/map.component';
import { DriverService, DriverVehicle, VehicleType } from '../../core/driver.service';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { NotificationService } from '../../core/notification.service';
import { ToastService } from '../../core/toast.service';
import { GeoFix, GeoPoint, GeoService } from '../../core/geo.service';
import { LocationSetterComponent, ChosenLocation } from '../../shared/location-setter/location-setter.component';
import { PlaceSearchComponent } from '../../shared/place-search/place-search.component';
import { PlaceResult, Ride } from '../../core/models';
import { TPipe } from '../../shared/t.pipe';
import { CurPipe } from '../../shared/cur.pipe';
import { I18nService } from '../../core/i18n.service';

type DriverStage = 'setup' | 'offline' | 'online' | 'request' | 'accepted' | 'in_progress' | 'completed';

@Component({
  selector: 'app-driver-home',
  standalone: true,
  imports: [CurPipe, MapComponent, PlaceSearchComponent, LocationSetterComponent, ReactiveFormsModule, DecimalPipe, TPipe],
  template: `
    <app-map #map (tapped)="onMapTap($event)" (driverMoved)="onDriverMoved($event)" />

    @if (stage() === 'setup') {
      <div class="sheet setup-sheet" data-testid="driver-setup">
        <h2>{{ (editingVehicle() ? 'drv.editVehicle' : 'drv.setup') | t }}</h2>
        <p class="dim">{{ 'drv.setupHint' | t }}</p>
        <form [formGroup]="setupForm" (ngSubmit)="saveSetup()">
          <label>{{ 'drv.vehicleType' | t }}</label>
          <div class="vt-grid" role="radiogroup" [attr.aria-label]="'drv.vehicleType' | t">
            @for (vt of vehicleTypes; track vt) {
              <button type="button" role="radio" class="vt" [attr.data-vehicle]="vt" [attr.aria-checked]="setupForm.controls.vehicleType.value === vt" [class.on]="setupForm.controls.vehicleType.value === vt" (click)="pickType(vt)">
                <strong>{{ ('tier.' + vt + '.label') | t }}</strong>
                <span>{{ ('tier.' + vt + '.blurb') | t }}</span>
              </button>
            }
          </div>
          @if (!hasProfile()) {
            <label for="lic">{{ 'drv.license' | t }}</label>
            <input id="lic" formControlName="licenseNumber" />
          }
          @if (!editingVehicle()) {
            <label for="plate">{{ 'drv.plate' | t }}</label>
            <input id="plate" formControlName="plateNumber" />
          }
          <div class="two">
            <div><label for="make">{{ 'drv.make' | t }}</label><input id="make" formControlName="make" /></div>
            <div><label for="model">{{ 'drv.model' | t }}</label><input id="model" formControlName="model" /></div>
          </div>
          <div class="two">
            <div><label for="color">{{ 'drv.color' | t }}</label><input id="color" formControlName="color" /></div>
            <div><label for="year">{{ 'drv.year' | t }}</label><input id="year" type="number" inputmode="numeric" formControlName="year" /></div>
          </div>
          <button class="cta" type="submit" [disabled]="setupForm.invalid">{{ (editingVehicle() ? 'drv.save' : 'drv.continue') | t }}</button>
          @if (editingVehicle()) {
            <button class="cancel-link" type="button" (click)="stage.set('offline')">{{ 'common.cancel' | t }}</button>
          }
        </form>
      </div>
    }

    @if (stage() === 'offline') {
      <div class="sheet center">
        <h2>{{ 'drv.offline' | t }}</h2>
        <p class="dim">{{ 'drv.offlineHint' | t }}</p>
        @if (vehicle(); as v) {
          <button type="button" class="my-vehicle" data-testid="my-vehicle" (click)="editVehicle()" [attr.aria-label]="'drv.editVehicle' | t">
            <span class="mv-type">{{ ('tier.' + v.vehicleType + '.label') | t }}</span>
            <span class="mv-desc">{{ v.make }} {{ v.model }} · {{ v.color }} · {{ v.plateNumber }}</span>
            <span class="mv-edit">{{ 'drv.editVehicle' | t }}</span>
          </button>
        }
        @if (errorMsg()) {
          <p class="sheet-error" role="alert" data-testid="driver-error">{{ errorMsg() }}</p>
        }
        <button class="cta" type="button" (click)="goOnline()">{{ 'drv.goOnline' | t }}</button>
        @if (todayEarnings() > 0) {
          <p class="earnings">{{ todayEarnings() | number: '1.2-2' }} {{ 'unit.egp' | t }} · {{ 'drv.earnedToday' | t }}</p>
        }
      </div>
    }

    @if (stage() === 'offline' || stage() === 'online') {
      <div class="top-stack">
        @if (stage() === 'online') {
          <div class="pill"><span class="pulse"></span> {{ 'drv.onlineWaiting' | t }}</div>
          <button class="offline-btn" type="button" data-testid="go-offline" (click)="goOffline()">{{ 'drv.goOffline' | t }}</button>
        }
        <div class="loc-bar" data-testid="driver-loc-bar">
          <button type="button" class="lb-text" (click)="panelOpen.set(!panelOpen())" [attr.aria-expanded]="panelOpen()">
            <small>{{ 'loc.yourLocation' | t }}</small>
            <strong data-testid="driver-loc-label">{{ locSet() ? (locLabel() || coordsText()) : ('loc.notSet' | t) }}</strong>
            <em class="chg" data-testid="driver-change">{{ locSet() ? ('loc.change' | t) : ('loc.set' | t) }}</em>
          </button>
          <button type="button" class="locate-btn" data-testid="driver-locate" (click)="locate()" [attr.aria-label]="'aria.useMyLocation' | t">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3.5"/><circle cx="12" cy="12" r="8"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3"/></svg>
          </button>
        </div>
        @if (!locSet() && needLocationMsg()) {
          <p class="need" role="alert" data-testid="driver-need-location">{{ 'driver.setLocationFirst' | t }}</p>
        }
        @if (panelOpen()) {
          <app-place-search #lsearch inputId="driver-location-search" placeholder="driver.searchLocation" [bias]="biasPoint()" (picked)="onPlacePicked($event)" />
        }
        <app-location-setter #setter (chosen)="onLocationChosen($event)" (previewed)="onPreview($event)" (declined)="onDeclined()" />
      </div>
    }

    @if (stage() === 'request') {
      <div class="sheet center request-card">
        <p class="kicker">{{ 'drv.newRequest' | t }}</p>
        <h2>{{ ('tier.' + activeRide()?.vehicleType + '.label') | t }} {{ 'drv.ride' | t }}</h2>
        @if (activeRide()?.proposedFare; as proposed) {
          <p class="proposed">{{ 'driver.proposedFare' | t }}: <strong>{{ proposed | number: '1.0-0' }} {{ 'unit.egp' | t }}</strong></p>
          <button class="cta" type="button" (click)="accept()">{{ 'drv.accept' | t }} {{ proposed | number: '1.0-0' }} {{ 'unit.egp' | t }}</button>
        } @else if (activeRide()?.estimatedFare; as estimate) {
          <p class="proposed" data-testid="req-fare">{{ 'driver.estimatedFare' | t }}: <strong>{{ estimate | number: '1.0-0' }} {{ 'unit.egp' | t }}</strong></p>
          <button class="cta" type="button" (click)="accept()">{{ 'drv.accept' | t }} {{ estimate | number: '1.0-0' }} {{ 'unit.egp' | t }}</button>
        } @else {
          <p class="dim">{{ 'drv.tapAccept' | t }}</p>
          <button class="cta" type="button" (click)="accept()">{{ 'drv.accept' | t }}</button>
        }
        @if (activeRide()?.distanceKm; as km) {
          <p class="proposed" data-testid="req-distance">{{ 'driver.tripDistance' | t }}: <strong>{{ km | number: '1.0-1' }} {{ 'unit.km' | t }}</strong></p>
        }
        <button class="decline-btn" type="button" data-testid="decline-request" (click)="decline()">{{ 'drv.decline' | t }}</button>
        <div class="counter-row">
          <input #offerAmount type="number" inputmode="decimal" min="35" [placeholder]="'driver.counterPlaceholder' | t" />
          <button class="offer-btn" type="button" (click)="sendOffer(offerAmount.value)">{{ 'driver.sendOffer' | t }}</button>
        </div>
        @if (offerSent()) {
          <p class="offer-sent">{{ 'driver.offerSent' | t }}</p>
        }
      </div>
    }

    @if (stage() === 'accepted' || stage() === 'in_progress') {
      <div class="sheet center">
        <h2>{{ (stage() === 'accepted' ? 'drv.headToPickup' : 'drv.tripInProgress') | t }}</h2>
        @if (stage() === 'accepted') {
          <button class="cta" type="button" (click)="startTrip()">{{ 'drv.startTrip' | t }}</button>
        } @else {
          <button class="cta" type="button" (click)="completeTrip()">{{ 'drv.completeTrip' | t }}</button>
        }
        @if (stage() === 'accepted') {
          @if (!confirmCancel()) {
            <button class="decline-btn" type="button" data-testid="cancel-ride" (click)="confirmCancel.set(true)">{{ 'drv.cancelRide' | t }}</button>
          } @else {
            <p class="dim" data-testid="cancel-confirm-text">{{ 'drv.cancelConfirm' | t }}</p>
            <button class="decline-btn" type="button" data-testid="cancel-ride-yes" (click)="cancelRide()">{{ 'drv.cancelYes' | t }}</button>
            <button class="cancel-link" type="button" data-testid="cancel-ride-no" (click)="confirmCancel.set(false)">{{ 'drv.cancelNo' | t }}</button>
          }
        } @else {
          @if (!confirmEndEarly()) {
            <button class="decline-btn" type="button" data-testid="end-early" (click)="confirmEndEarly.set(true)">{{ 'drv.endEarly' | t }}</button>
          } @else {
            <p class="dim" data-testid="end-early-confirm">{{ 'drv.endEarlyConfirm' | t }}</p>
            <select class="end-reason" data-testid="end-early-reason" (change)="endReason.set($any($event.target).value)">
              <option value="BREAKDOWN">{{ 'drv.endBreakdown' | t }}</option>
              <option value="ROAD_CLOSED">{{ 'drv.endRoadClosed' | t }}</option>
              <option value="RIDER_REQUESTED">{{ 'drv.endRiderAsked' | t }}</option>
              <option value="OTHER">{{ 'drv.endOther' | t }}</option>
            </select>
            <button class="decline-btn" type="button" data-testid="end-early-yes" (click)="endTripEarly()">{{ 'drv.endEarlyYes' | t }}</button>
            <button class="cancel-link" type="button" data-testid="end-early-no" (click)="confirmEndEarly.set(false)">{{ 'drv.cancelNo' | t }}</button>
          }
        }
      </div>
    }

    @if (stage() === 'completed') {
      <div class="sheet center">
        <h2>{{ 'drv.tripCompleted' | t }}</h2>
        @if (activeRide()?.fare; as fare) {
          <p class="fare">{{ fare.totalAmount | number: '1.2-2' }} {{ fare.currency | cur }}</p>
        }
        @if (activeRide()?.endedEarly) {
          <p class="dim" data-testid="ended-early-note">{{ 'drv.endedEarlyNote' | t }}: {{ endReasonText() | t }}</p>
        }
        @if (rated()) {
          <p class="fare" data-testid="rated">{{ 'rate.thanks' | t }}</p>
        } @else {
          <div class="rate">
            <div class="stars">
              @for (n of [1,2,3,4,5]; track n) {
                <button type="button" class="star" [class.on]="stars() >= n" [attr.aria-label]="n + ' star'" (click)="stars.set(n)">★</button>
              }
            </div>
            <button class="offer-btn" type="button" [disabled]="stars() === 0" (click)="submitRating()">{{ 'rate.submit' | t }}</button>
          </div>
        }
        <button class="cta" type="button" (click)="backOnline()">{{ 'drv.backOnline' | t }}</button>
      </div>
    }
  `,
  styles: `
    .rate { margin: 0 0 16px; }
    .stars { display: flex; justify-content: center; gap: 6px; margin: 10px 0 12px; flex: none; }
      .star { background: none; border: none; font-size: 36px; color: var(--text-dim); opacity: 0.55; padding: 4px 5px; line-height: 1; min-width: 44px; min-height: 44px; }
    .star.on { color: #f5b301; opacity: 1; }
    .sheet-error { margin: 0 0 10px; padding: 10px 12px; border: 1px solid var(--danger); background: var(--danger-soft); color: var(--text); border-radius: var(--radius-md); font-size: 13px; text-align: start; }
    :host { display: block; position: absolute; inset: 0; }
    .sheet {
      position: absolute; bottom: 0; left: 0; right: 0; z-index: 400;
      background: var(--bg-elev); border: 1px solid var(--line); border-bottom: none;
      border-radius: var(--radius-xl) var(--radius-xl) 0 0;
      padding: 22px 20px calc(env(safe-area-inset-bottom, 0px) + 96px);
      box-shadow: var(--shadow-lg); animation: pop var(--dur-med) var(--ease-out);
    }
    .center { text-align: center; }
    .setup-sheet { max-height: calc(100dvh - 190px); overflow-y: auto; overscroll-behavior: contain; }
    .vt-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(104px, 1fr)); gap: 8px; margin-bottom: 14px; }
    .vt { display: flex; flex-direction: column; gap: 2px; text-align: start; padding: 10px 12px; min-height: 56px; border-radius: var(--radius-md); background: var(--bg); border: 1px solid var(--line); color: var(--text); cursor: pointer; }
    .vt span { font-size: 11.5px; color: var(--text-dim); }
    .vt.on { border-color: var(--brand); background: var(--brand-soft); box-shadow: inset 0 0 0 1px var(--brand); }
    .two { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    .cancel-link { width: 100%; margin-top: 8px; background: none; border: none; color: var(--text-dim); font-weight: 600; min-height: 44px; cursor: pointer; }
    .my-vehicle { width: 100%; display: flex; flex-direction: column; gap: 2px; text-align: start; padding: 10px 14px; margin: 0 0 12px; border-radius: var(--radius-md); background: var(--bg); border: 1px solid var(--line); color: var(--text); cursor: pointer; min-height: 56px; }
    .mv-type { font-weight: 800; }
    .mv-desc { font-size: 12.5px; color: var(--text-dim); }
    .mv-edit { font-size: 12px; color: var(--brand-strong); font-weight: 700; }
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
    .top-stack {
      position: absolute; top: calc(env(safe-area-inset-top, 0px) + 84px); left: 50%; transform: translateX(-50%);
      width: min(420px, calc(100% - 32px)); z-index: 450; display: flex; flex-direction: column; gap: 8px;
    }
    .pill {
      align-self: center; background: var(--bg-glass); backdrop-filter: blur(16px); border: 1px solid var(--line);
      border-radius: 30px; padding: 10px 20px; display: flex; gap: 9px; align-items: center;
      font-size: 13.5px; font-weight: 600; box-shadow: var(--shadow-md); white-space: nowrap;
      animation: pop var(--dur-med) var(--ease-out);
    }
    .pulse { width: 9px; height: 9px; border-radius: 50%; background: var(--accent); animation: pulse-dot 1.4s infinite; }
    .fare { font-size: 32px; font-weight: 800; margin: 4px 0 14px; letter-spacing: -0.02em; }
    .loc-bar {
      display: flex; align-items: center; gap: 8px; padding: 6px 6px 6px 14px;
      background: var(--bg-elev); border: 1px solid var(--line); border-radius: var(--radius-lg); box-shadow: var(--shadow-md);
    }
    .lb-text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; text-align: start; background: none; border: none; color: var(--text); cursor: pointer; padding: 4px 0; min-height: 44px; justify-content: center; }
    .lb-text .chg { font-style: normal; align-self: flex-start; margin-top: 2px; font-size: 11.5px; font-weight: 700; color: var(--brand-strong); border: 1px solid var(--brand-strong); border-radius: 999px; padding: 1px 10px; }
    .lb-text small { color: var(--text-dim); font-size: 11.5px; }
    .lb-text strong { font-size: 13.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .locate-btn {
      flex: none; width: 48px; height: 48px; border-radius: 50%; display: grid; place-items: center;
      background: var(--brand-soft); color: var(--brand-strong); border: 1px solid var(--line); cursor: pointer;
    }
    .need { margin: 0; padding: 10px 14px; border-radius: var(--radius-md); background: var(--bg-elev); border: 1px solid var(--warn); font-size: 13px; }
    .offline-btn { align-self: center; border: 0; border-radius: 999px; padding: 8px 16px; background: var(--bg-card); color: var(--text); box-shadow: 0 6px 20px rgba(0,0,0,.25); font-weight: 600; cursor: pointer; min-height: 44px; }
    .earnings { color: var(--accent); font-weight: 700; margin: 12px 0 0; }
    .request-card { border-color: var(--brand); }
    .decline-btn { width: 100%; margin-top: 10px; padding: 12px; border-radius: var(--radius-md, 14px); border: 1px solid var(--line); background: transparent; color: var(--danger, #e5484d); font-weight: 700; font-size: 14.5px; }
    .proposed { color: var(--text-dim); font-size: 14px; margin: 0 0 10px; }
    .proposed strong { color: var(--text); font-size: 17px; }
    .counter-row { display: flex; gap: 8px; margin-top: 10px; }
    .counter-row input { flex: 1; margin-bottom: 0; }
    .offer-btn {
      padding: 10px 18px; min-height: 42px; border-radius: var(--radius-md); border: 1px solid var(--brand);
      background: var(--brand-soft); color: var(--brand-strong); font-weight: 700; white-space: nowrap;
      transition: transform var(--dur-fast) var(--ease-spring);
    }
    .offer-btn:active { transform: scale(0.95); }
    .end-reason {
      width: 100%; padding: 12px 16px; margin: 4px 0 2px; min-height: 46px;
      border-radius: var(--radius-md); border: 1px solid var(--line); background: var(--bg-card); color: var(--text);
      font: inherit; font-weight: 700; text-align: start; cursor: pointer;
      appearance: none; -webkit-appearance: none;
      background-image: url("data:image/svg+xml;charset=utf-8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%239aa7bd' stroke-width='2' stroke-linecap='round'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E");
      background-repeat: no-repeat; background-position: right 14px center; background-size: 18px;
    }
    :host-context([dir='rtl']) .end-reason { background-position: left 14px center; }
    .end-reason:focus { outline: none; border-color: var(--brand); box-shadow: var(--ring); }
    .end-reason option { background: var(--bg-elev); color: var(--text); }
    .offer-btn:disabled { opacity: 0.5; }
    .offer-sent { color: var(--accent); font-size: 12.5px; font-weight: 700; margin: 10px 0 0; }
  `,
})
export class DriverHomeComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('map') map!: MapComponent;

  private driverService = inject(DriverService);
  private auth = inject(AuthService);
  private notifications = inject(NotificationService);
  private toasts = inject(ToastService);
  private fb = inject(FormBuilder);
  private i18n = inject(I18nService);

  readonly stage = signal<DriverStage>('offline');
  readonly activeRide = signal<Ride | null>(null);
  readonly confirmCancel = signal(false);
  readonly confirmEndEarly = signal(false);
  readonly endReason = signal('OTHER');
  readonly todayEarnings = signal(0);

  readonly vehicleTypes: VehicleType[] = ['MOTO', 'STANDARD', 'COMFORT', 'XL', 'PREMIUM'];
  readonly hasProfile = signal(false);
  readonly editingVehicle = signal(false);
  readonly vehicle = signal<DriverVehicle | null>(null);

  setupForm = this.fb.nonNullable.group({
    vehicleType: ['' as VehicleType | '', [Validators.required]],
    licenseNumber: ['', [Validators.required, Validators.minLength(4)]],
    plateNumber: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(20)]],
    make: ['', [Validators.required, Validators.maxLength(50)]],
    model: ['', [Validators.required, Validators.maxLength(50)]],
    color: ['', [Validators.required, Validators.maxLength(30)]],
    year: [new Date().getFullYear() - 3, [Validators.required, Validators.min(1980), Validators.max(2100)]],
  });

  pickType(vt: VehicleType): void {
    this.setupForm.controls.vehicleType.setValue(vt);
    this.setupForm.controls.vehicleType.markAsDirty();
  }

  private applySetupMode(): void {
    const c = this.setupForm.controls;
    const needLicense = !this.hasProfile();
    const needPlate = !this.editingVehicle();
    needLicense ? c.licenseNumber.enable() : c.licenseNumber.disable();
    needPlate ? c.plateNumber.enable() : c.plateNumber.disable();
  }

  editVehicle(): void {
    const v = this.vehicle();
    if (!v) return;
    this.editingVehicle.set(true);
    this.setupForm.patchValue({
      vehicleType: v.vehicleType, make: v.make, model: v.model, color: v.color, year: v.year,
    });
    this.applySetupMode();
    this.stage.set('setup');
  }

  private locationSub?: Subscription;
  private pollSub?: Subscription;
  private wsSub?: Subscription;
  private simLat = 30.0444;
  private simLng = 31.2357;
  private geo = inject(GeoService);
  @ViewChild('setter') setter?: LocationSetterComponent;
  @ViewChild('lsearch') lsearch?: PlaceSearchComponent;
  /** True once the driver confirmed, searched for or tapped a position. Nothing is shown or sent before that. */
  readonly locSet = signal(false);
  readonly locLabel = signal('');
  readonly panelOpen = signal(true);
  readonly needLocationMsg = signal(false);

  ngAfterViewInit(): void {
    const saved = this.geo.saved();
    if (saved) {
      this.locSet.set(true);
      this.locLabel.set(saved.label ?? '');
      this.panelOpen.set(false);
      this.placeDriver(saved);
      setTimeout(() => this.setter?.useSaved(saved), 0);
    }
  }

  biasPoint(): GeoPoint | null {
    return this.locSet() ? { lat: this.simLat, lng: this.simLng } : null;
  }

  coordsText(): string {
    return `${this.simLat.toFixed(4)}, ${this.simLng.toFixed(4)}`;
  }

  private placeDriver(p: GeoPoint, center = true): void {
    this.simLat = p.lat;
    this.simLng = p.lng;
    this.map.setDriver(p.lat, p.lng, this.stage() === 'offline' || this.stage() === 'online');
    if (center) this.map.centerOn(p.lat, p.lng);
    this.pushLocation();
  }

  private pushLocation(): void {
    const driverId = this.auth.currentUserId();
    if (driverId && this.stage() === 'online') {
      this.driverService.updateLocation(driverId, this.simLat, this.simLng).subscribe({ error: () => {} });
    }
  }

  locate(): void {
    this.setter?.locate();
    this.panelOpen.set(true);
  }

  onPreview(fix: GeoFix): void {
    this.map.showMe(fix.lat, fix.lng, fix.accuracy);
  }

  onDeclined(): void {
    this.map.clearMe();
    this.panelOpen.set(true);
    setTimeout(() => this.lsearch?.focus(), 0);
  }

  onLocationChosen(c: ChosenLocation): void {
    this.map.clearMe();
    this.locSet.set(true);
    this.needLocationMsg.set(false);
    this.locLabel.set(c.label ?? '');
    this.panelOpen.set(false);
    this.placeDriver(c);
  }

  onPlacePicked(place: PlaceResult): void {
    const p = { lat: place.lat, lng: place.lng };
    this.geo.save(p, place.displayName);
    this.setter?.setChosen(p, place.displayName);
    this.map.clearMe();
    this.locSet.set(true);
    this.needLocationMsg.set(false);
    this.locLabel.set(place.name);
    this.panelOpen.set(false);
    this.placeDriver(p);
  }

  onMapTap(point: GeoPoint): void {
    if (this.stage() !== 'offline' && this.stage() !== 'online') return;
    this.map.clearMe();
    this.setter?.setChosen(point);
    this.locSet.set(true);
    this.needLocationMsg.set(false);
    this.locLabel.set('');
    this.placeDriver(point, false);
    void this.geo.remember(point).then((label) => { if (label) this.locLabel.set(label); });
  }

  onDriverMoved(point: GeoPoint): void {
    if (this.stage() !== 'offline' && this.stage() !== 'online') return;
    this.map.clearMe();
    this.setter?.setChosen(point);
    this.locSet.set(true);
    this.needLocationMsg.set(false);
    this.locLabel.set('');
    this.placeDriver(point, false);
    void this.geo.remember(point).then((label) => { if (label) this.locLabel.set(label); });
  }

  ngOnInit(): void {
    this.applySetupMode();
    this.driverService.myProfile().subscribe({
      next: (p) => {
        this.hasProfile.set(true);
        this.vehicle.set(p.vehicle ?? null);
        this.applySetupMode();
        this.stage.set(p.vehicle ? 'offline' : 'setup');
        if (p.vehicle) this.resumeActiveRide();
      },
      error: (err) => {
        this.hasProfile.set(false);
        this.applySetupMode();
        this.stage.set(err?.status === 404 ? 'setup' : 'offline');
      },
    });
    this.loadEarnings();
  }

  private resumeActiveRide(): void {
    const driverId = this.auth.currentUserId();
    if (!driverId) return;
    this.driverService.rides(driverId).subscribe({
      next: (history) => {
        const active = history.find((r) => r.status === 'IN_PROGRESS' || r.status === 'ACCEPTED');
        if (!active || this.stage() === 'online') return;
        this.activeRide.set(active);
        this.showRide(active);
        this.stage.set(active.status === 'ACCEPTED' ? 'accepted' : 'in_progress');
        this.pollSub?.unsubscribe();
        this.wsSub?.unsubscribe();
        this.startRequestPolling();
      },
      error: () => {},
    });
  }

  private loadEarnings(): void {
    const today = new Date().toDateString();
    this.driverService.earnings().subscribe({
      next: (page) => this.todayEarnings.set(
        page.content
          .filter((p) => p.status === 'SUCCEEDED' && new Date(p.createdAt).toDateString() === today)
          .reduce((s, p) => s + p.amount, 0)),
      error: (e) => this.fail(e),
    });
  }

  saveSetup(): void {
    if (this.setupForm.invalid) return;
    const v = this.setupForm.getRawValue();
    const vehicleType = v.vehicleType as VehicleType;
    const done = (vehicle: DriverVehicle) => {
      this.vehicle.set(vehicle);
      this.hasProfile.set(true);
      this.editingVehicle.set(false);
      this.applySetupMode();
      this.stage.set('offline');
    };
    const detail = { vehicleType, make: v.make.trim(), model: v.model.trim(), color: v.color.trim(), year: Number(v.year) };
    if (this.editingVehicle()) {
      const plate = this.vehicle()?.plateNumber ?? '';
      this.driverService.updateVehicle(detail).subscribe({ next: () => done({ ...detail, plateNumber: plate }), error: (e) => this.fail(e) });
      return;
    }
    const full = { ...detail, plateNumber: v.plateNumber.trim() };
    const call = this.hasProfile()
      ? this.driverService.createVehicle(full)
      : this.driverService.createProfile(v.licenseNumber.trim(), full);
    call.subscribe({ next: () => done(full), error: (e) => this.fail(e) });
  }

  goOnline(retried = false): void {
    if (!this.locSet()) {
      this.needLocationMsg.set(true);
      this.panelOpen.set(true);
      return;
    }
    this.errorMsg.set('');
    this.driverService.goOnline().subscribe({
      next: () => {
        this.stage.set('online');
        this.startLocationLoop();
        this.startRequestPolling();
      },
      error: (e) => {
        const msg = String(e?.error?.message ?? '');
        if (!retried && /currently on ride/i.test(msg)) {
          this.driverService.releaseStaleRide().subscribe({
            next: () => this.goOnline(true),
            error: () => {
              this.fail(e, 'drv.goOnlineFailed');
              this.refreshRides();
            },
          });
          return;
        }
        this.fail(e, 'drv.goOnlineFailed');
      },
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
      if (n.type === 'PAYMENT_SUCCEEDED') this.loadEarnings();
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
        if (this.stage() === 'accepted' || this.stage() === 'in_progress') {
          const latest = current ? history.find((r) => r.id === current.id) : undefined;
          if (!latest || latest.status === 'CANCELLED') {
            this.activeRide.set(null);
            this.stars.set(0);
            this.clearRoutes();
            this.stage.set('online');
            this.toasts.show({ body: this.i18n.t('drv.riderCancelled'), tone: 'notice', testId: 'driver-notice', durationMs: 12000 });
          }
          return;
        }
        if (this.stage() === 'online' && pending.length > 0) {
          this.activeRide.set(pending[0]);
          this.showRide(pending[0]);
          this.stage.set('request');
        } else if (this.stage() === 'request' && !pending.some((r) => r.id === current?.id)) {
          this.activeRide.set(null);
          this.stars.set(0);
          this.clearRoutes();
          this.stage.set('online');
        }
      },
      error: () => {},
    });
  }

  private routeKey = '';

  private showRide(ride: Ride): void {
    this.map.setPickup(ride.pickupLat, ride.pickupLng);
    this.map.setDropoff(ride.dropoffLat, ride.dropoffLng);
    const key = `${ride.id}:${ride.status}`;
    if (key === this.routeKey) return;
    this.routeKey = key;
    this.map.fitAll();
    this.loadLeg(ride.pickupLat, ride.pickupLng, ride.dropoffLat, ride.dropoffLng, key, (c) => this.map.drawRoute(c), ride.routeIndex);
    if (ride.status === 'ACCEPTED' && this.locSet()) {
      this.loadLeg(this.simLat, this.simLng, ride.pickupLat, ride.pickupLng, key, (c) => this.map.drawApproach(c));
    } else {
      this.map.drawApproach(null);
    }
  }

  private loadLeg(aLat: number, aLng: number, bLat: number, bLng: number, key: string, draw: (c: [number, number][]) => void, routeIndex?: number | null): void {
    const straight: [number, number][] = [[aLng, aLat], [bLng, bLat]];
    this.api.postUnwrapped<{ route?: { geometry?: [number, number][] } }>('/api/maps/route', { pickupLat: aLat, pickupLng: aLng, dropoffLat: bLat, dropoffLng: bLng, routeIndex: routeIndex ?? undefined }).subscribe({
      next: (res) => { if (key === this.routeKey) draw(res?.route?.geometry?.length ? res.route.geometry : straight); },
      error: () => { if (key === this.routeKey) draw(straight); },
    });
  }

  private clearRoutes(): void {
    this.routeKey = '';
    this.map.drawRoute(null);
    this.map.drawApproach(null);
    this.map.clearPickup();
    this.map.clearDropoff();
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

  private fail(e: { error?: { message?: string } }, prefixKey?: string): void {
    const detail = this.i18n.api(e);
    const text = prefixKey ? `${this.i18n.t(prefixKey)} ${detail}` : detail;
    this.errorMsg.set(text);
    if (this.stage() !== 'offline' && this.stage() !== 'online') {
      this.toasts.show({ body: text, tone: 'error', testId: 'driver-error-toast', durationMs: 12000 });
    }
    setTimeout(() => this.errorMsg.set(''), 12000);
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

  cancelRide(): void {
    const ride = this.activeRide();
    if (!ride) return;
    this.driverService.cancel(ride.id, 'Driver cancelled').subscribe({
      next: () => {
        this.confirmCancel.set(false);
        this.activeRide.set(null);
        this.stars.set(0);
        this.clearRoutes();
        this.stage.set('online');
        this.toasts.show({ body: this.i18n.t('drv.youCancelled'), tone: 'notice', testId: 'driver-notice', durationMs: 12000 });
      },
      error: (e) => {
        this.confirmCancel.set(false);
        this.fail(e);
        this.refreshRides();
      },
    });
  }

  decline(): void {
    const ride = this.activeRide();
    if (!ride) return;
    this.driverService.decline(ride.id).subscribe({
      next: () => {
        this.activeRide.set(null);
        this.clearRoutes();
        this.stage.set('online');
      },
      error: (e) => {
        this.fail(e);
        this.refreshRides();
      },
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
        this.showRide({ ...updated, status: 'ACCEPTED' });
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
        this.showRide({ ...updated, status: 'IN_PROGRESS' });
      },
      error: (e) => this.fail(e),
    });
  }

  endReasonText(): string {
    const reason = this.activeRide()?.endReason ?? this.endReason();
    return reason === 'BREAKDOWN' ? 'drv.endBreakdown'
      : reason === 'ROAD_CLOSED' ? 'drv.endRoadClosed'
      : reason === 'RIDER_REQUESTED' ? 'drv.endRiderAsked'
      : 'drv.endOther';
  }

  endTripEarly(): void {
    const ride = this.activeRide();
    if (!ride) return;
    this.driverService.endEarly(ride.id, this.endReason()).subscribe({
      next: (updated) => {
        this.confirmEndEarly.set(false);
        this.activeRide.set(updated);
        this.stage.set('completed');
      },
      error: (e) => {
        this.confirmEndEarly.set(false);
        this.fail(e);
      },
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
  }
}
