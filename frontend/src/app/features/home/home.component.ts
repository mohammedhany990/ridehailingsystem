import { I18nService } from '../../core/i18n.service';
import { AfterViewInit, Component, OnDestroy, ViewChild, inject, signal, computed, effect, untracked, HostListener } from '@angular/core';
import { colorKey } from '../../core/vehicle-colors';
import { DecimalPipe, NgTemplateOutlet } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { EMPTY, catchError, forkJoin, of, Subscription, TimeoutError, interval, switchMap, timeout } from 'rxjs';

const PAYMENT_WAIT_ATTEMPTS = 10;
const PAYMENT_WAIT_MS = 1000;
const PAY_TIMEOUT_MS = 25000;
import { MapComponent } from '../../shared/map/map.component';
import { DriverHomeComponent } from '../driver/driver-home.component';
import { ProfileService } from '../../core/profile.service';
import { AuthService } from '../../core/auth.service';
import { RideService } from '../../core/ride.service';
import { NotificationService } from '../../core/notification.service';
import { TPipe } from '../../shared/t.pipe';
import { CurPipe } from '../../shared/cur.pipe';
import { FareEstimate, FareOffer, Payment, PlaceResult, Ride, DriverCard } from '../../core/models';
import { StripeSheetComponent } from '../pay/stripe-sheet.component';
import { PayRideComponent } from '../pay/pay-ride.component';
import { ApiService } from '../../core/api.service';
import { GeoFix, GeoService } from '../../core/geo.service';
import { LocationSetterComponent, ChosenLocation } from '../../shared/location-setter/location-setter.component';
import { PlaceSearchComponent } from '../../shared/place-search/place-search.component';
import { AddressService, languageOf, resolveRouteEnds } from '../../core/address.service';
import { ConnectivityService } from '../../core/connectivity.service';

type Stage = 'pickup' | 'dropoff' | 'vehicle' | 'estimate' | 'requested' | 'active' | 'done';

interface TierOption {
  type: string;
  label: string;
  blurb: string;
  capacity: number;
  estimate?: FareEstimate;
}

const MIN_TRIP_KM = 0.1;
// A route or a fare that never comes back leaves the rider looking at a sheet that never fills in, with
// nothing to tap and no idea whether to wait. Both are bounded so the failure is visible and retryable.
const FARE_TIMEOUT_MS = 10000;
// Each tick is bounded below the interval: switchMap replaces a tick that is still in flight, so a
// deadline longer than the interval would never be reached and a hung poll would stay silent.
const POLL_INTERVAL_MS = 3000;
const POLL_TIMEOUT_MS = 2500;

function straightKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const r = Math.PI / 180;
  const x = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(x));
}

const TIERS: TierOption[] = [
  { type: 'MOTO', label: 'Moto', blurb: 'Fastest through traffic', capacity: 1 },
  { type: 'STANDARD', label: 'Standard', blurb: 'Everyday rides', capacity: 4 },
  { type: 'COMFORT', label: 'Comfort', blurb: 'Newer cars, extra legroom', capacity: 4 },
  { type: 'XL', label: 'XL', blurb: 'Up to 6 riders', capacity: 6 },
  { type: 'PREMIUM', label: 'Premium', blurb: 'High-end cars', capacity: 4 },
];

/** The ride state each socket event means for the rider's screen. */
const STATUS_FROM_EVENT: Record<string, Ride['status']> = {
  RIDE_ACCEPTED: 'ACCEPTED',
  RIDE_STARTED: 'IN_PROGRESS',
  RIDE_COMPLETED: 'COMPLETED',
  RIDE_CANCELLED: 'CANCELLED',
};

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [NgTemplateOutlet, CurPipe, MapComponent, PlaceSearchComponent, LocationSetterComponent, DriverHomeComponent, TPipe, DecimalPipe, StripeSheetComponent, PayRideComponent, RouterLink],
  template: `
    <ng-template #routeChipsTpl>
      @if (routes().length > 1) {
            <div class="route-chips" role="radiogroup" [attr.aria-label]="'home.routes' | t">
              @for (r of routes(); track $index) {
                <button type="button" role="radio" class="route-chip" data-testid="route-chip" [attr.aria-checked]="routeChoice() === $index" [class.selected]="routeChoice() === $index" (click)="selectRoute($index)">
                  <strong>{{ ($index === 0 ? 'home.routeFastest' : 'home.routeAlt') | t }}{{ $index === 0 ? '' : ' ' + ($index + 1) }}</strong>
                  <span>{{ r.distanceKm | number: '1.1-1' }} {{ 'unit.km' | t }} · {{ r.durationMinutes | number: '1.0-0' }} {{ 'unit.min' | t }}</span>
                </button>
              }
            </div>
          }
    </ng-template>
    @if (!roleKnown()) {
      <div class="role-loading" data-testid="home-loading"></div>
    } @else if (isDriver()) {
      <app-driver-home />
    } @else {
    <app-map #map data-testid="rider-map" (tapped)="onMapTap($event)" (pickupMoved)="onPickupMoved($event)" />

    @if (stage() === 'pickup' || stage() === 'dropoff') {
      <div class="top-stack">
        <div class="hint-card">
          <strong>{{ (stage() === 'pickup' ? 'home.pickup' : 'home.dropoff') | t }}</strong>
          <span>{{ 'home.whereTo' | t }}</span>
          @if (tripError()) {
            <span class="trip-error" role="alert" data-testid="trip-error">{{ tripError() | t }}</span>
          }
          @if (stage() === 'dropoff') {
            <span class="pk-row">
              <span class="pk" data-testid="pickup-label">{{ pickupLabel() || pickupCoords() }}</span>
              <button type="button" class="pk-change" data-testid="change-pickup" (click)="changePickup()">{{ 'home.changePickup' | t }}</button>
            </span>
          }
        </div>
        @if (stage() === 'pickup') {
          <app-place-search #pickupSearch inputId="pickup-search" placeholder="home.searchPickup" [bias]="biasPoint()" (picked)="onPickupPicked($event)" />
        } @else {
          <app-place-search #destSearch inputId="destination-search" placeholder="home.searchDestination" [bias]="biasPoint()" (picked)="onDestinationPicked($event)" (edited)="onDestEdited()" />
        }
        <app-location-setter #setter (chosen)="onLocationChosen($event)" (previewed)="onLocationPreview($event)" (declined)="onLocationDeclined()" />
      </div>
      @if (unpaid(); as due) {
        @if (!pendingDest()) {
          <div class="unpaid-dock">
            <div class="unpaid-card" data-testid="unpaid-banner">
              <span class="uc-badge">{{ 'unpaid.badge' | t }}</span>
              <span class="uc-amount"><span class="uc-prefix">{{ 'unpaid.owe' | t }} </span>{{ due.amount | number: '1.2-2' }} {{ due.currency | cur }}</span>
              <app-pay-ride [paymentId]="due.id" [status]="due.status" [compact]="true" (paid)="onUnpaidPaid()" />
              <a class="uc-link" [routerLink]="['/trips', due.rideId, 'replay']">{{ 'unpaid.viewTrip' | t }}</a>
            </div>
          </div>
        }
      }
      <button type="button" class="locate-btn" [class.raised]="pendingDest()" data-testid="rider-locate" (click)="locate()" [attr.aria-label]="'home.locate' | t">
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3.5"/><circle cx="12" cy="12" r="8"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3"/></svg>
      </button>
    }

    @if (stage() === 'dropoff' && pendingDest(); as place) {
      <div class="dest-confirm" data-testid="dest-confirm">
        <div class="dc-text"><strong>{{ place.name }}</strong><span>{{ place.displayName }}</span></div>
        <button type="button" class="cta" data-testid="dest-confirm-btn" (click)="confirmDestination()">{{ 'home.confirmDestination' | t }}</button>
      </div>
    }

    @if (stage() === 'vehicle') {
      <div class="sheet vehicle-sheet" role="dialog" data-testid="vehicle-sheet" [attr.aria-label]="'home.chooseVehicle' | t">
        <div class="grabber"></div>
        <button type="button" class="sheet-close" id="close-vehicle" (click)="closeEstimate()" [attr.aria-label]="'common.cancel' | t">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
        </button>
        <div class="sheet-body">
          <h3 class="vh">{{ 'home.chooseVehicle' | t }}</h3>
          <p class="vsub">{{ 'home.chooseVehicleHint' | t }}</p>
          <ng-container [ngTemplateOutlet]="routeChipsTpl" />
          @if (routeKm() > 0) {
            <div class="route-summary">
              <span>{{ routeKm() | number: '1.1-1' }} {{ 'unit.km' | t }}</span>
              <span class="dot">·</span>
              <span>{{ routeMin() | number: '1.0-0' }} {{ 'unit.min' | t }}</span>
            </div>
          }
          <div class="tiers" role="radiogroup" [attr.aria-label]="'home.chooseVehicle' | t">
            @for (tier of tiers(); track tier.type) {
              <button type="button" role="radio" class="tier" [attr.data-vehicle]="tier.type" [attr.aria-checked]="selectedTier() === tier.type" [class.selected]="selectedTier() === tier.type" (click)="selectTier(tier.type)">
              <div class="tier-icon" [attr.data-tier]="tier.type" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                  @if (tier.type === 'MOTO') {
                    <circle cx="6" cy="17" r="3"/><circle cx="18" cy="17" r="3"/><path d="M6 17h6l3-7h3M12 7h2l1.5 3"/>
                  } @else if (tier.type === 'XL') {
                    <path d="M3 16V8a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v8M3 16h18M3 16v1a1 1 0 0 0 1 1h1m14-2v1a1 1 0 0 1-1 1h-1"/><circle cx="8" cy="18" r="1.6"/><circle cx="16" cy="18" r="1.6"/><path d="M7 6v4m4-4v4m4-4v4"/>
                  } @else if (tier.type === 'PREMIUM') {
                    <path d="M4 15l1.6-4.6A2 2 0 0 1 7.5 9h9a2 2 0 0 1 1.9 1.4L20 15m-16 0h16v3h-2.5m-11 0H4v-3Zm3 3a1.8 1.8 0 1 0 0-.01Zm10 0a1.8 1.8 0 1 0 0-.01Z"/><path d="M12 5l1.2 1.8L15 6l-.6 1.9"/>
                  } @else if (tier.type === 'COMFORT') {
                    <path d="M4 15l1.6-4.6A2 2 0 0 1 7.5 9h9a2 2 0 0 1 1.9 1.4L20 15m-16 0h16v3h-2.5m-11 0H4v-3Zm3 3a1.8 1.8 0 1 0 0-.01Zm10 0a1.8 1.8 0 1 0 0-.01Z"/><path d="M9 9V7.5A1.5 1.5 0 0 1 10.5 6h3A1.5 1.5 0 0 1 15 7.5V9"/>
                  } @else {
                    <path d="M4 15l1.6-4.6A2 2 0 0 1 7.5 9h9a2 2 0 0 1 1.9 1.4L20 15m-16 0h16v3h-2.5m-11 0H4v-3Zm3 3a1.8 1.8 0 1 0 0-.01Zm10 0a1.8 1.8 0 1 0 0-.01Z"/>
                  }
                </svg>
              </div>
                <div class="tier-meta">
                  <strong>{{ ('tier.' + tier.type + '.label') | t }}</strong>
                  <span>{{ ('tier.' + tier.type + '.blurb') | t }}</span>
                </div>
                <div class="tier-cap"><span>{{ tier.capacity }}</span><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="8" r="3.2"/><path d="M5 20a7 7 0 0 1 14 0"/></svg></div>
              </button>
            }
          </div>
        </div>
        <div class="sheet-footer">
          <button type="button" class="cta" data-testid="vehicle-continue" [disabled]="routeKm() < 0.1" (click)="continueFromVehicle()">
            {{ ('home.continue' | t) + ' · ' + (('tier.' + selectedTier() + '.label') | t) }}
          </button>
          <button type="button" class="cancel-link" (click)="closeEstimate()">{{ 'common.cancel' | t }}</button>
        </div>
      </div>
    }

    @if (stage() === 'estimate') {
      <div class="sheet" role="dialog" [attr.aria-label]="'home.fareOptions' | t">
        <div class="grabber"></div>
        <button type="button" class="sheet-close" id="close-estimate" (click)="closeEstimate()" [attr.aria-label]="'common.cancel' | t">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
        </button>
        <div class="sheet-body">
        <ng-container [ngTemplateOutlet]="routeChipsTpl" />
        @if (routeKm() > 0) {
          <div class="route-summary">
            <span>{{ routeKm() | number: '1.1-1' }} {{ 'unit.km' | t }}</span>
            <span class="dot">·</span>
            <span>{{ routeMin() | number: '1.0-0' }} {{ 'unit.min' | t }}</span>
          </div>
        }

        <div class="promo-row">
          <input #promoInput [placeholder]="'home.promo' | t" [value]="promo()" />
          <button type="button" class="promo-btn" (click)="applyPromo(promoInput.value)">{{ 'home.apply' | t }}</button>
        </div>
        @if (promoMessage()) {
          <div class="promo-msg" [class.bad]="promoBad()">{{ promoMessage() }}</div>
        }

        <div class="offer-row">
          <input #offerInput type="number" inputmode="decimal" min="35" [placeholder]="'home.offerYourFare' | t" [value]="proposedFare() ?? ''" (input)="onProposedInput(offerInput.value)" />
          @if (suggestedFare() !== null) {
            <button type="button" class="chip" (click)="applySuggested(offerInput)">{{ suggestedFare() | number: '1.0-0' }} {{ 'unit.egp' | t }}</button>
          }
        </div>

        <div class="tiers">
          @for (tier of tiers(); track tier.type) {
            @if (tier.type === selectedTier()) {
            <button type="button" class="tier selected" data-testid="chosen-vehicle" (click)="changeVehicle()" [attr.aria-label]="'home.changeVehicle' | t">
              <div class="tier-icon" [attr.data-tier]="tier.type" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                  @if (tier.type === 'MOTO') {
                    <circle cx="6" cy="17" r="3"/><circle cx="18" cy="17" r="3"/><path d="M6 17h6l3-7h3M12 7h2l1.5 3"/>
                  } @else if (tier.type === 'XL') {
                    <path d="M3 16V8a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v8M3 16h18M3 16v1a1 1 0 0 0 1 1h1m14-2v1a1 1 0 0 1-1 1h-1"/><circle cx="8" cy="18" r="1.6"/><circle cx="16" cy="18" r="1.6"/><path d="M7 6v4m4-4v4m4-4v4"/>
                  } @else if (tier.type === 'PREMIUM') {
                    <path d="M4 15l1.6-4.6A2 2 0 0 1 7.5 9h9a2 2 0 0 1 1.9 1.4L20 15m-16 0h16v3h-2.5m-11 0H4v-3Zm3 3a1.8 1.8 0 1 0 0-.01Zm10 0a1.8 1.8 0 1 0 0-.01Z"/><path d="M12 5l1.2 1.8L15 6l-.6 1.9"/>
                  } @else if (tier.type === 'COMFORT') {
                    <path d="M4 15l1.6-4.6A2 2 0 0 1 7.5 9h9a2 2 0 0 1 1.9 1.4L20 15m-16 0h16v3h-2.5m-11 0H4v-3Zm3 3a1.8 1.8 0 1 0 0-.01Zm10 0a1.8 1.8 0 1 0 0-.01Z"/><path d="M9 9V7.5A1.5 1.5 0 0 1 10.5 6h3A1.5 1.5 0 0 1 15 7.5V9"/>
                  } @else {
                    <path d="M4 15l1.6-4.6A2 2 0 0 1 7.5 9h9a2 2 0 0 1 1.9 1.4L20 15m-16 0h16v3h-2.5m-11 0H4v-3Zm3 3a1.8 1.8 0 1 0 0-.01Zm10 0a1.8 1.8 0 1 0 0-.01Z"/>
                  }
                </svg>
              </div>
              <div class="tier-meta">
                <strong>{{ ('tier.' + tier.type + '.label') | t }}</strong>
                <span>{{ ('tier.' + tier.type + '.blurb') | t }}</span>
              </div>
              <div class="tier-price">
                @if (tier.estimate) {
                  <strong><bdi>{{ tier.estimate.estimatedMinFare | number: '1.0-0' }}–{{ tier.estimate.estimatedMaxFare | number: '1.0-0' }}</bdi></strong>
                  <span>{{ tier.estimate.currency | cur }}</span>
                } @else if (!estimatesFailed()) {
                  <span class="shimmer"></span>
                }
              </div>
            </button>
            }
          }
        </div>
        <button type="button" class="cancel-link change-vehicle" data-testid="change-vehicle" (click)="changeVehicle()">{{ 'home.changeVehicle' | t }}</button>
        @if (estimatesFailed()) {
          <div class="trip-error req-error fare-error" role="alert" data-testid="fare-error">
            <span>{{ 'home.fareUnavailable' | t }}</span>
            <button type="button" class="chip" data-testid="fare-retry" (click)="retryEstimates()">{{ 'common.retry' | t }}</button>
          </div>
        }
        @if (requestError()) {
          <div class="trip-error req-error" role="alert" data-testid="request-error">{{ requestError() | t }}</div>
        }
        </div>

        <div class="sheet-footer">
          <button type="button" class="cta" [disabled]="requesting() || routeKm() < 0.1" (click)="requestRide()">
            {{ requesting() ? ('common.loading' | t) + '…' : ('home.requestRide' | t) + ' · ' + (('tier.' + selectedTier() + '.label') | t) }}
          </button>
          <button type="button" class="cancel-link" (click)="closeEstimate()">{{ 'common.cancel' | t }}</button>
        </div>
      </div>
    }

    @if (stage() === 'requested') {
      <div class="sheet small">
        <div class="status-pulse"><span class="pulse"></span></div>
        <h2>{{ 'home.findingDriver' | t }}</h2>
        @if (searchLong()) {
          <p class="your-offer" role="status">{{ 'home.noDrivers' | t }}</p>
        }
        @if (ride()?.proposedFare; as proposed) {
          <p class="your-offer">{{ 'home.yourOffer' | t }}: {{ proposed | number: '1.0-0' }} {{ 'unit.egp' | t }}</p>
        }
        <div class="offer-row counter-row">
          <input #counterInput type="number" inputmode="decimal" min="35" [placeholder]="'home.counterFare' | t" />
          <button type="button" class="chip" (click)="counterFare(counterInput.value)">{{ 'home.updateFare' | t }}</button>
        </div>
        @if (pendingOffers().length) {
          <div class="offers">
            <p class="offers-title">{{ 'home.driverOffers' | t }}</p>
            @for (offer of pendingOffers(); track offer.id) {
              <div class="offer-card">
                <strong>{{ offer.amount | number: '1.0-0' }} {{ offer.currency | cur }}</strong>
                <div class="offer-actions">
                  <button type="button" class="offer-accept" (click)="acceptOffer(offer.id)">{{ 'home.acceptOffer' | t }}</button>
                  <button type="button" class="offer-decline" (click)="declineOffer(offer.id)">{{ 'home.declineOffer' | t }}</button>
                </div>
              </div>
            }
          </div>
        }
        <button type="button" class="ghost danger" data-testid="cancel-ride" (click)="cancelRide()">{{ 'home.cancelRide' | t }}</button>
        @if (cancelError()) {
          <span class="trip-error" role="alert" data-testid="cancel-error">{{ cancelError() }}</span>
        }
      </div>
    }

    @if (stage() === 'active') {
      <div class="sheet trip-sheet" role="dialog" data-testid="trip-sheet" [attr.aria-label]="statusKey() | t">
        <div class="grabber"></div>

        @if (refreshFailed()) {
          <!-- The trip on screen is the last one the server sent, and the poll behind it is failing.
               The ride is not gone, so this is a line on the sheet with a way to retry, not an error
               screen, and it is not the connection banner: the rest of the app is still answering. -->
          <p class="refresh-warn" role="status" data-testid="ride-refresh-failed">
            <span>{{ 'home.refreshFailed' | t }}</span>
            <button type="button" class="chip" data-testid="ride-refresh-retry" (click)="refreshNow()">{{ 'common.retry' | t }}</button>
          </p>
        }

        <div class="trip-head">
          <span class="live-dot" [class.on]="ride()?.status === 'ACCEPTED'" aria-hidden="true"></span>
          <strong class="trip-status" data-testid="trip-status">{{ statusKey() | t }}</strong>
          @if (etaMin() !== null) {
            <span class="trip-eta" data-testid="trip-eta" data-eta-state="estimate">{{ etaMin() | number: '1.0-0' }} {{ (ride()?.status === 'IN_PROGRESS' ? 'home.minRemaining' : 'home.eta') | t }}</span>
          } @else {
            <!-- The driver's position has not arrived yet. The slot says so in the interface language
                 instead of leaving a gap or a zero: the rider is owed a reason, not a blank. The two
                 reasons are not the same one: before the trip starts the app is locating the driver,
                 and once it is under way the driver is in the car, so "Locating driver" there would
                 say something the app does not mean. -->
            <span class="trip-eta" data-testid="trip-eta"
                  [attr.data-eta-state]="ride()?.status === 'IN_PROGRESS' ? 'estimating' : 'locating'">{{ (ride()?.status === 'IN_PROGRESS' ? 'home.estimatingTime' : 'home.locatingDriver') | t }}</span>
          }
        </div>

        @if (driverCard(); as d) {
          <div class="driver-card" data-testid="driver-card">
            <span class="driver-photo" data-testid="driver-photo">
              @if (d.hasAvatar) {
                <img [attr.src]="driverPhoto()" [attr.alt]="d.name || ('home.driver' | t)" />
              } @else {
                <span class="driver-initial">{{ driverInitial() }}</span>
              }
            </span>
            <div class="driver-main">
              <div class="driver-line">
                <strong data-testid="driver-name">{{ d.name || ('home.driver' | t) }}</strong>
                @if (d.rating !== null) {
                  <span class="driver-rating" data-testid="driver-rating">★ {{ d.rating | number: '1.1-1' }}</span>
                }
                @if ((d.totalRides ?? 0) > 0) {
                  <span class="driver-trips" data-testid="driver-trips">{{ d.totalRides }} {{ 'home.trips' | t }}</span>
                }
                @if (d.plateNumber) {
                  <!-- A plain number in a box beside the fare read as a second price. The tag says what
                       it is, so the digits cannot be mistaken for an amount. -->
                  <span class="plate" dir="ltr" data-testid="driver-plate"
                        [attr.title]="('home.plate' | t) + ' ' + d.plateNumber"
                        [attr.aria-label]="('home.plate' | t) + ' ' + d.plateNumber">
                    <span class="plate-tag" aria-hidden="true">{{ 'home.plate' | t }}</span>
                    <span class="plate-number">{{ d.plateNumber }}</span>
                  </span>
                }
              </div>
              @if (carLine()) {
                <span class="driver-car" data-testid="driver-car">{{ carLine() }}</span>
              }
            </div>
          </div>

          @if (contactable()) {
            <div class="driver-actions">
              <a class="action-btn" [attr.href]="callHref()" data-testid="call-driver">
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2Z"/></svg>
                <span>{{ 'home.callDriver' | t }}</span>
              </a>
              <button type="button" class="action-btn" data-testid="message-driver" [attr.aria-expanded]="quickMessagesOpen()" (click)="toggleQuickMessages()">
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 8.5 8.5 0 0 1-3.8-.9L3 21l1.9-5.2A8.4 8.4 0 0 1 4 11.5a8.4 8.4 0 0 1 8.5-8.4 8.4 8.4 0 0 1 8.5 8.4Z"/></svg>
                <span>{{ 'home.messageDriver' | t }}</span>
              </button>
            </div>
            @if (quickMessagesOpen()) {
              <div class="quick-msgs" data-testid="quick-messages">
                @for (m of quickMessages(); track m.key) {
                  <a class="quick-msg" [attr.href]="smsHref(m.text)" [attr.data-testid]="'quick-' + m.key">{{ m.key | t }}</a>
                }
                <div class="quick-links">
                  <a [attr.href]="smsHref('')" data-testid="open-sms">{{ 'home.openSms' | t }}</a>
                  <a [attr.href]="whatsappHref()" target="_blank" rel="noopener" data-testid="open-whatsapp">{{ 'home.openWhatsapp' | t }}</a>
                </div>
              </div>
            }
          }
        } @else if (driverCardLoading()) {
          <p class="driver-loading" data-testid="driver-loading">{{ 'home.driverLoading' | t }}</p>
        }

        <div class="trip-route" data-testid="trip-route">
          <div class="leg">
            <span class="leg-dot pickup" aria-hidden="true"></span>
            <div class="leg-text">
              <span class="leg-label">{{ 'home.tripPickup' | t }}</span>
              <strong data-testid="trip-pickup">{{ pickupText() }}</strong>
              @if (pickupFallback(); as fb) {
                <em class="lang-tag" data-testid="trip-pickup-lang">{{ (fb === 'ar' ? 'addr.fallbackAr' : 'addr.fallbackEn') | t }}</em>
              }
            </div>
          </div>
          <div class="leg">
            <span class="leg-dot dropoff" aria-hidden="true"></span>
            <div class="leg-text">
              <span class="leg-label">{{ 'home.tripDropoff' | t }}</span>
              <strong data-testid="trip-dropoff">{{ dropoffText() }}</strong>
              @if (dropoffFallback(); as fb) {
                <em class="lang-tag" data-testid="trip-dropoff-lang">{{ (fb === 'ar' ? 'addr.fallbackAr' : 'addr.fallbackEn') | t }}</em>
              }
            </div>
          </div>
          <div class="trip-meta">
            @if (tripKm() !== null) {
              <span data-testid="trip-km">{{ tripKm() | number: '1.1-1' }} {{ 'unit.km' | t }}</span>
            }
            @if (tripFare() !== null) {
              <span class="dot">·</span>
              <span data-testid="trip-fare">{{ tripFare() | number: '1.0-0' }} {{ 'unit.egp' | t }}</span>
            }
          </div>
        </div>

        <!-- Cancel exists only where it can succeed. ACCEPTED is the whole cancellable set: the
             backend's RideStatus has no ARRIVING state yet, and IN_PROGRESS refuses by design. -->
        @if (ride()?.status === 'ACCEPTED') {
          <button type="button" class="quiet-cancel" data-testid="cancel-ride" (click)="cancelRide()">{{ 'home.cancelRide' | t }}</button>
        }
        @if (cancelError()) {
          <span class="trip-error" role="alert" data-testid="cancel-error">{{ cancelError() }}</span>
        }
      </div>
    }

    @if (stage() === 'done') {
      <div class="sheet small">
        <h2>{{ 'trip.receipt' | t }}</h2>
        @if (ride()?.fare; as fare) {
          <div class="fare-total">{{ fare.totalAmount | number: '1.2-2' }} {{ fare.currency | cur }}</div>
        }
        @if (ride()?.endedEarly) {
          <p class="dim" data-testid="ended-early-rider">{{ 'home.endedEarly' | t }}: {{ endedReasonKey() | t }}</p>
        }
        @if (!paid()) {
          <button type="button" class="cta" [disabled]="paying()" (click)="pay()">
            {{ paying() ? ('common.loading' | t) + '…' : ('pay.testPay' | t) }}
          </button>
        }
        @if (preparingPayment()) {
          <p class="dim" data-testid="preparing-payment">{{ 'pay.preparing' | t }}</p>
        }
        @if (payError()) {
          <p class="pay-error" role="alert">{{ payError() }}</p>
        }
        @if (paid()) {
          <p class="paid-ok">{{ receipt() }}</p>
        }
        <div class="rate" role="group" [attr.aria-label]="'home.rate' | t">
          @if (rated()) {
            <p class="paid-ok" data-testid="rated">{{ 'rate.thanks' | t }}</p>
          } @else {
            <p class="your-offer">{{ 'rate.prompt' | t }}</p>
            <div class="stars">
              @for (n of [1,2,3,4,5]; track n) {
                <button type="button" class="star" [class.on]="stars() >= n" [attr.aria-label]="n + ' star'" (click)="stars.set(n)">★</button>
              }
            </div>
            <button type="button" class="chip rate-submit" [disabled]="stars() === 0" (click)="submitRating()">{{ 'rate.submit' | t }}</button>
          }
        </div>
        <button type="button" class="ghost" (click)="reset()">{{ 'common.back' | t }}</button>
      </div>
    }

    @if (stripeSession(); as s) {
      <app-stripe-sheet
        [clientSecret]="s.clientSecret"
        [publishableKey]="s.publishableKey"
        [paymentId]="s.paymentId"
        [amount]="s.amount"
        [currency]="s.currency"
        (succeeded)="onStripePaid()"
        (failed)="onStripeFailed($event)"
      />
    }
      }
  `,
  styles: `
    :host { display: block; position: absolute; inset: 0; }
    .top-stack {
      position: absolute; top: calc(env(safe-area-inset-top, 0px) + 84px); left: 50%; transform: translateX(-50%);
      width: min(420px, calc(100% - 32px)); z-index: 450;
      display: flex; flex-direction: column; gap: 8px; max-height: calc(100% - 190px); overflow: visible;
    }
    .hint-card {
      align-self: center; background: var(--bg-glass); backdrop-filter: blur(16px); border: 1px solid var(--line);
      border-radius: var(--radius-lg); padding: 10px 22px; text-align: center; max-width: 100%;
      display: flex; flex-direction: column; gap: 2px; animation: pop var(--dur-med) var(--ease-out);
      box-shadow: var(--shadow-md);
    }
    .hint-card .trip-error { color: var(--danger); font-size: 12px; max-width: 300px; white-space: normal; text-align: center; }
    .unpaid-dock {
      position: absolute; z-index: 455; left: 50%; transform: translateX(-50%);
      bottom: calc(env(safe-area-inset-bottom, 0px) + 96px);
      width: min(560px, calc(100% - 32px)); animation: pop var(--dur-med) var(--ease-out);
    }
    .unpaid-card {
      width: 100%; background: var(--bg-glass); backdrop-filter: blur(16px);
      border: 1px solid var(--line); border-radius: var(--radius-lg); padding: 7px 10px;
      display: flex; flex-wrap: wrap; align-items: center; gap: 8px; box-shadow: var(--shadow-md);
    }
    .uc-badge { font-size: 11.5px; font-weight: 800; color: #2a1a00; background: var(--warn); padding: 3px 10px; border-radius: 20px; flex: none; }
    .uc-link { font-size: 12px; font-weight: 700; color: var(--brand-strong); text-decoration: none; margin-inline-start: auto; }
    .uc-amount { font-size: 13px; font-weight: 700; flex: 0 1 auto; white-space: nowrap; }
    @media (max-width: 480px) {
      .uc-prefix { display: none; }
      .uc-link { display: none; }
      .unpaid-dock { width: calc(100% - 120px); left: 16px; transform: none; }
    }
    .hint-card .pk-row { display: flex; align-items: center; justify-content: center; gap: 8px; }
    .hint-card .pk-change { border: 1px solid var(--brand-strong); background: var(--brand-soft); color: var(--brand-strong); border-radius: 999px; padding: 4px 12px; min-height: 28px; font-size: 12px; font-weight: 700; cursor: pointer; flex: none; }
    .hint-card .pk { color: var(--brand-strong); font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 300px; }
    .locate-btn.raised { bottom: calc(env(safe-area-inset-bottom, 0px) + 196px); }
    .dest-confirm {
      position: absolute; z-index: 460; left: 16px; right: 80px; bottom: calc(env(safe-area-inset-bottom, 0px) + 96px);
      max-width: 420px; margin-inline: auto; padding: 12px 14px; border-radius: var(--radius-lg);
      background: var(--bg-elev); border: 1px solid var(--brand); box-shadow: var(--shadow-lg);
      display: flex; flex-direction: column; gap: 10px; animation: pop var(--dur-med) var(--ease-out);
    }
    .dc-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
    .dc-text strong { font-size: 15px; }
    .dc-text span { font-size: 12px; color: var(--text-dim); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .locate-btn {
      position: absolute; right: 16px; bottom: calc(env(safe-area-inset-bottom, 0px) + 96px); z-index: 450;
      width: 48px; height: 48px; border-radius: 50%; display: grid; place-items: center;
      background: var(--bg-elev); color: var(--brand-strong); border: 1px solid var(--line);
      box-shadow: var(--shadow-md); transition: transform var(--dur-fast);
    }
    .locate-btn:active { transform: scale(0.92); }
    .locate-btn.busy { opacity: 0.6; }

    .rate { margin: 14px 0 6px; flex: none; }
    .stars { display: flex; justify-content: center; gap: 6px; margin-bottom: 10px; flex: none; }
      .star { background: none; border: none; font-size: 36px; color: var(--text-dim); opacity: 0.55; padding: 4px 5px; line-height: 1; min-width: 44px; min-height: 44px; }
    .star.on { color: #f5b301; opacity: 1; }
    .rate-submit { padding: 10px 22px; min-height: 42px; display: inline-flex; align-items: center; justify-content: center; flex: none; }
    .hint-card span { color: var(--text-dim); font-size: 13px; }
    .sheet {
      position: absolute; bottom: calc(env(safe-area-inset-bottom, 0px) + 70px); left: 0; right: 0; z-index: 400;
      background: var(--bg-elev); border: 1px solid var(--line); border-bottom: none;
      border-radius: var(--radius-xl) var(--radius-xl) 0 0;
      padding: 12px 18px 14px;
      box-shadow: var(--shadow-lg); animation: pop var(--dur-med) var(--ease-out);
      max-height: calc(100dvh - env(safe-area-inset-bottom, 0px) - 70px - 84px);
      display: flex; flex-direction: column; overflow-y: auto;
      max-width: 560px; margin: 0 auto;
    }
    .sheet-body { flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; }
    .sheet.small { text-align: center; padding-top: 22px; }
    .trip-head { display: flex; align-items: center; gap: 8px; margin: 2px 0 12px; }
    .trip-status { font-size: 17px; letter-spacing: -0.01em; }
    .trip-eta { margin-inline-start: auto; font-size: 13px; font-weight: 700; color: var(--brand-strong); background: var(--brand-soft); border-radius: 999px; padding: 4px 10px; white-space: nowrap; }
    .live-dot { width: 9px; height: 9px; border-radius: 50%; background: var(--brand); flex: none; }
    .live-dot.on { animation: pulseDot 1.6s var(--ease-out) infinite; }
    @keyframes pulseDot {
      0% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--brand) 45%, transparent); }
      70% { box-shadow: 0 0 0 9px color-mix(in srgb, var(--brand) 0%, transparent); }
      100% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--brand) 0%, transparent); }
    }
    .driver-card { display: flex; align-items: center; gap: 12px; padding: 12px; border-radius: var(--radius-lg); background: var(--bg); border: 1px solid var(--line); margin-bottom: 10px; }
    .driver-photo { width: 52px; height: 52px; border-radius: 50%; overflow: hidden; flex: none; display: grid; place-items: center; background: var(--brand-soft); color: var(--brand-strong); font-weight: 800; font-size: 20px; }
    .driver-photo img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .driver-main { display: flex; flex-direction: column; gap: 2px; min-width: 0; flex: 1 1 auto; }
    .driver-line { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .driver-line strong { font-size: 15.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 100%; }
    .driver-rating { font-size: 13px; font-weight: 700; color: #f5b301; white-space: nowrap; }
    .driver-trips { font-size: 12.5px; color: var(--text-dim); white-space: nowrap; }
    .driver-car { font-size: 13px; color: var(--text-dim); line-height: 1.3; }
    .plate {
      flex: none; margin-inline-start: auto; direction: ltr; unicode-bidi: plaintext; text-align: center;
      padding: 4px 8px 5px; border-radius: 8px; background: var(--bg-elev); border: 1px solid var(--line);
      color: var(--text); white-space: nowrap; display: inline-flex; flex-direction: column; align-items: center; gap: 1px;
    }
    .plate-tag { font-size: 9px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: var(--text-faint); line-height: 1; }
    .plate-number { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-weight: 800; font-size: 13px; letter-spacing: 0.06em; line-height: 1.1; }
    .driver-actions { display: flex; gap: 8px; margin-bottom: 10px; }
    .action-btn { flex: 1; display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 44px; border-radius: var(--radius-md); border: 1px solid var(--line); background: var(--bg); color: var(--text); font-weight: 700; font-size: 14px; text-decoration: none; cursor: pointer; }
    .action-btn:hover { border-color: var(--brand); color: var(--brand-strong); }
    .quick-msgs { display: flex; flex-direction: column; gap: 6px; margin-bottom: 10px; padding: 10px; border-radius: var(--radius-md); background: var(--bg); border: 1px dashed var(--line); }
    .quick-msg { text-align: start; padding: 9px 12px; border-radius: var(--radius-sm); background: var(--bg-elev); border: 1px solid var(--line); color: var(--text); font-size: 13.5px; text-decoration: none; }
    .quick-links { display: flex; gap: 16px; justify-content: center; padding-top: 2px; }
    .quick-links a { color: var(--brand-strong); font-size: 13px; font-weight: 700; text-decoration: none; }
    .driver-loading { margin: 0 0 10px; color: var(--text-dim); font-size: 13px; }
    .trip-route { display: flex; flex-direction: column; gap: 10px; padding: 12px; border-radius: var(--radius-lg); background: var(--bg); border: 1px solid var(--line); }
    .leg { display: flex; align-items: flex-start; gap: 10px; }
    .leg-dot { width: 10px; height: 10px; border-radius: 50%; margin-top: 5px; flex: none; }
    .leg-dot.pickup { background: #22d3a7; }
    .leg-dot.dropoff { background: var(--brand); }
    .leg-text { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
    .leg-label { font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; color: var(--text-dim); }
    .lang-tag { align-self: flex-start; font-style: normal; font-size: 10.5px; font-weight: 700; color: var(--text-dim); border: 1px solid var(--line); border-radius: 6px; padding: 1px 6px; margin-top: 2px; }
    .leg-text strong { font-size: 14px; font-weight: 600; line-height: 1.3; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
    .trip-meta { display: flex; gap: 6px; align-items: center; justify-content: flex-end; color: var(--text-dim); font-size: 12.5px; }
    .role-loading { position: absolute; inset: 0; }
    .quiet-cancel { margin-top: 10px; align-self: center; background: none; border: none; color: var(--text-dim); font-size: 13px; font-weight: 600; text-decoration: underline; text-underline-offset: 3px; padding: 8px 12px; min-height: 40px; cursor: pointer; }
    .quiet-cancel:hover { color: var(--danger); }
    .grabber { width: 42px; height: 4px; border-radius: 4px; background: var(--line); margin: 0 auto 12px; }
    .route-chips { display: flex; gap: 8px; margin-bottom: 10px; overflow-x: auto; }
    .route-chip { flex: 1; min-width: 110px; display: flex; flex-direction: column; gap: 2px; align-items: center; padding: 8px 10px; border-radius: var(--radius-md); background: var(--bg); border: 1px solid var(--line); color: var(--text); font-size: 12.5px; }
    .route-chip strong { font-size: 13px; }
    .route-chip span { color: var(--text-dim); }
    .route-chip.selected { border-color: var(--brand); box-shadow: 0 0 0 1px var(--brand); }
    .route-summary { display: flex; gap: 8px; justify-content: center; color: var(--text-dim); font-size: 13px; margin-bottom: 12px; }
    .promo-row { display: flex; gap: 8px; margin-bottom: 6px; }
    .promo-row input {
      flex: 1; padding: 11px 14px; border-radius: var(--radius-md);
      background: var(--bg); border: 1px solid var(--field-line); color: var(--text);
      text-transform: uppercase; letter-spacing: 1px; font-size: 13px;
    }
    .promo-row input:focus { outline: none; border-color: var(--brand); }
    .promo-btn {
      padding: 0 18px; border-radius: var(--radius-md); border: 1px solid var(--brand);
      background: var(--brand-soft); color: var(--brand-strong); font-weight: 700;
      transition: transform var(--dur-fast) var(--ease-spring);
    }
    .promo-btn:active { transform: scale(0.95); }
    .promo-msg { font-size: 12.5px; color: var(--accent); margin: 0 2px 8px; }
    .promo-msg.bad { color: var(--danger); }
    .vh { margin: 2px 0 4px; font-size: 18px; }
    .vsub { margin: 0 0 10px; color: var(--text-dim); font-size: 13px; }
    .tier-cap { display: flex; align-items: center; gap: 4px; color: var(--text-dim); font-size: 13px; font-weight: 600; }
    .change-vehicle { margin-top: -4px; }
    .req-error { margin: 8px 0 0; color: var(--danger); font-size: 13px; }
    .fare-error { display: flex; align-items: center; justify-content: center; gap: 8px; }
    .tiers { display: flex; flex-direction: column; gap: 8px; margin-bottom: 14px; }
    .tier {
      display: flex; align-items: center; gap: 14px; text-align: start;
      padding: 12px 14px; border-radius: var(--radius-md);
      background: var(--bg); border: 1.5px solid var(--line); color: var(--text);
      transition: border-color var(--dur-fast), background var(--dur-fast), transform var(--dur-fast) var(--ease-spring);
    }
    .tier:active { transform: scale(0.985); }
    .tier.selected { border-color: var(--brand); background: var(--brand-soft); }
    .tier-icon { width: 46px; height: 46px; border-radius: var(--radius-sm); background: var(--bg-card); display: grid; place-items: center; color: var(--text-dim); }
    .tier.selected .tier-icon { color: var(--brand-strong); background: var(--bg-elev); }
    .tier-meta { flex: 1; display: flex; flex-direction: column; }
    .tier-meta span { font-size: 12px; color: var(--text-dim); }
    .tier-price { text-align: end; display: flex; flex-direction: column; }
    .tier-price span { font-size: 11px; color: var(--text-faint); }
    .shimmer { display: block; width: 56px; height: 14px; border-radius: 6px; background: var(--line); animation: fade-in 1s infinite alternate; }
    .sheet-footer { flex: none; padding-top: 10px; }
    .sheet-close {
      position: absolute; top: 8px; inset-inline-end: 12px; width: 36px; height: 36px; border-radius: 50%;
      display: grid; place-items: center; background: var(--bg); border: 1px solid var(--line); color: var(--text-dim); z-index: 2;
    }
    .sheet-close:hover { color: var(--text); }
    .cancel-link {
      display: block; width: 100%; margin-top: 8px; padding: 12px; background: transparent; border: none;
      color: var(--text-dim); font-weight: 600; font-size: 14px;
    }
    .locate-warn {
      position: absolute; z-index: 450; left: 16px; right: 80px; bottom: calc(env(safe-area-inset-bottom, 0px) + 100px);
      padding: 10px 14px; border-radius: var(--radius-md); background: var(--bg-elev); border: 1px solid var(--line);
      color: var(--text); font-size: 13px; box-shadow: var(--shadow-lg);
    }
    .diag { display: block; margin-top: 4px; color: var(--text-dim); font-size: 11.5px; }
    .warn-link { display: block; margin-top: 6px; padding: 6px 0; background: none; border: none; color: var(--brand-strong); font-weight: 700; font-size: 13px; cursor: pointer; }
    .cta {
      width: 100%; padding: 15px; border: none; border-radius: var(--radius-md);
      background: linear-gradient(135deg, var(--brand), var(--brand-deep));
      color: #fff; font-weight: 700; font-size: 15px;
      box-shadow: 0 10px 26px color-mix(in srgb, var(--brand) 35%, transparent);
      transition: transform var(--dur-fast) var(--ease-spring), filter var(--dur-fast);
    }
    .cta:active:not(:disabled) { transform: scale(0.98); }
    .cta:disabled { opacity: 0.55; }
    .ghost {
      width: 100%; margin-top: 10px; padding: 12px; border-radius: var(--radius-md);
      border: 1px solid var(--line); background: transparent; color: var(--text-dim); font-weight: 600;
    }
    .ghost.danger { color: var(--danger); border-color: var(--danger-soft); background: var(--danger-soft); }
    h2 { margin: 6px 0 10px; font-size: 19px; letter-spacing: -0.01em; }
    .eta { color: var(--text-dim); margin: 0 0 8px; }
    .status-pulse { display: grid; place-items: center; margin-bottom: 6px; }
    .pulse { width: 14px; height: 14px; border-radius: 50%; background: var(--brand); animation: pulse-dot 1.2s infinite; }
    .fare-total { font-size: 34px; font-weight: 800; letter-spacing: -0.02em; margin: 8px 0 14px; }
    .pay-error { color: #ff6b6b; font-size: 13px; margin-top: 8px; }
    .paid-ok { color: var(--accent); font-weight: 700; margin: 10px 0 0; }
    .offer-row { display: flex; gap: 8px; margin-bottom: 10px; }
    .offer-row input {
      flex: 1; padding: 11px 14px; border-radius: var(--radius-md);
      background: var(--bg); border: 1px solid var(--field-line); color: var(--text); font-size: 13.5px;
    }
    .offer-row input:focus { outline: none; border-color: var(--brand); }
    .chip {
      padding: 0 16px; border-radius: var(--radius-md); border: 1px solid var(--line);
      background: var(--bg-card); color: var(--text-dim); font-weight: 700; white-space: nowrap;
      transition: transform var(--dur-fast) var(--ease-spring);
    }
    .chip:active { transform: scale(0.95); }
    .chip.rate-submit { padding: 10px 22px; min-height: 42px; display: inline-flex; align-items: center; justify-content: center; }
    .your-offer { color: var(--text-dim); font-size: 13px; margin: 0 0 8px; }
    .counter-row { margin-top: 6px; }
    .offers { text-align: start; margin-top: 10px; }
    .offers-title { font-size: 12.5px; color: var(--text-dim); margin: 0 0 6px; }
    .offer-card {
      display: flex; align-items: center; justify-content: space-between; gap: 10px;
      padding: 11px 14px; border-radius: var(--radius-md); margin-bottom: 8px;
      background: var(--brand-soft); border: 1.5px solid var(--brand);
      animation: pop var(--dur-med) var(--ease-out);
    }
    .offer-card strong { font-size: 17px; }
    .offer-actions { display: flex; gap: 8px; }
    .offer-accept {
      padding: 8px 16px; border: none; border-radius: var(--radius-sm);
      background: var(--brand); color: #fff; font-weight: 700;
    }
    .offer-decline {
      padding: 8px 14px; border-radius: var(--radius-sm);
      border: 1px solid var(--line); background: transparent; color: var(--text-dim); font-weight: 600;
    }
  `,
})
export class HomeComponent implements AfterViewInit, OnDestroy {
  @ViewChild('map') map!: MapComponent;

  private rideService = inject(RideService);
  private notifications = inject(NotificationService);
  private i18n = inject(I18nService);
  private profileService = inject(ProfileService);
  private addresses = inject(AddressService);

  private auth = inject(AuthService);
  /** The role is only acted on once the profile has answered; until then this screen stays neutral. */
  readonly roleKnown = computed(() => this.profileService.roleKnown());
  readonly role = computed(() => this.profileService.profile()?.role ?? this.auth.currentRole());
  readonly isDriver = computed(() => this.role() === 'DRIVER');
  private api = inject(ApiService);
  private router = inject(Router);

  readonly stage = signal<Stage>('pickup');
  readonly stars = signal(0);
  readonly rated = signal(false);
  readonly searchLong = signal(false);
  private searchTimer?: ReturnType<typeof setTimeout>;
  readonly tiers = signal<TierOption[]>(TIERS.map((t) => ({ ...t })));
  readonly selectedTier = signal('STANDARD');
  readonly ride = signal<Ride | null>(null);
  readonly tripError = signal('');
  readonly routeKm = signal(0);
  readonly routeMin = signal(0);
  readonly routes = signal<{ distanceKm: number; durationMinutes: number; geometry: [number, number][] | null }[]>([]);
  readonly routeChoice = signal(0);
  readonly etaMin = signal<number | null>(null);
  readonly promo = signal('');
  readonly promoMessage = signal('');
  readonly promoBad = signal(false);
  readonly requesting = signal(false);
  readonly requestError = signal('');
  readonly estimatesFailed = signal(false);
  readonly paying = signal(false);
  readonly payError = signal('');
  readonly cancelError = signal('');
  readonly refreshFailed = signal(false);
  readonly preparingPayment = signal(false);
  readonly stripeSession = signal<{ clientSecret: string; publishableKey: string; paymentId: string; amount: number; currency: string } | null>(null);
  readonly paid = signal(false);
  readonly receipt = signal('');
  readonly proposedFare = signal<number | null>(null);
  readonly offers = signal<FareOffer[]>([]);
  readonly driverCard = signal<DriverCard | null>(null);
  readonly driverCardLoading = signal(false);
  readonly quickMessagesOpen = signal(false);
  readonly driverNear = signal(false);
  readonly pickupText = signal('');
  readonly dropoffText = signal('');
  readonly pickupFallback = signal<'en' | 'ar' | null>(null);
  readonly dropoffFallback = signal<'en' | 'ar' | null>(null);
  private driverCardRideId = '';
  private labelsRideId = '';

  /** The same rule, the same reason: a language change re-resolves the labels already on screen. */
  private readonly relabelOnLanguage = effect(() => {
    this.i18n.lang();
    const ride = untracked(() => this.ride());
    if (!ride) return;
    this.labelsRideId = '';
    this.ensurePlaceLabels(ride);
  });

  readonly contactable = computed(() => !!this.driverCard()?.phone);
  readonly statusKey = computed(() => {
    if (this.ride()?.status === 'IN_PROGRESS') return 'home.headingToDestination';
    return this.driverNear() ? 'home.driverArriving' : 'home.driverOnWay';
  });
  readonly driverInitial = computed(() => (this.driverCard()?.name ?? '?').trim().charAt(0).toUpperCase());
  readonly driverPhoto = computed(() => {
    const id = this.driverCard()?.driverId;
    return id ? this.profileService.avatarUrl(id) : '';
  });
  readonly carLine = computed(() => {
    const d = this.driverCard();
    if (!d) return '';
    // The colour is a resolved attribute and follows the interface language; the make, the model and
    // the year are the car's own names and stay as they are.
    const color = colorKey(d.color) ? this.i18n.t('color.' + colorKey(d.color)) : d.color;
    const parts = [color, d.make, d.model].filter((x) => !!x && String(x).trim() !== '');
    if (d.year) parts.push(String(d.year));
    return parts.join(' · ');
  });
  readonly tripKm = computed(() => {
    const ride = this.ride();
    if (!ride) return null;
    return ride.distanceKm ?? (this.routeKm() > 0 ? this.routeKm() : null);
  });
  readonly tripFare = computed(() => {
    const ride = this.ride();
    if (!ride) return null;
    return ride.negotiatedAmount ?? ride.proposedFare ?? ride.estimatedFare ?? ride.fare?.totalAmount ?? null;
  });
  readonly unpaid = signal<Payment | null>(null);

  readonly pendingOffers = computed(() => this.offers().filter((o) => o.status === 'PENDING'));
  readonly suggestedFare = computed(() => {
    const tier = this.tiers().find((x) => x.type === this.selectedTier());
    if (!tier?.estimate) return null;
    return Math.round((tier.estimate.estimatedMinFare + tier.estimate.estimatedMaxFare) / 2);
  });

  private pickup: { lat: number; lng: number } | null = null;
  private dropoff: { lat: number; lng: number } | null = null;
  private routeCoords: [number, number][] | null = null;
  private pollSub?: Subscription;
  private socketSub?: Subscription;

  readonly selectedTierLabel = computed(
    () => this.tiers().find((t) => t.type === this.selectedTier())?.label ?? '',
  );


  submitRating(): void {
    const ride = this.ride();
    if (!ride?.driverId || this.stars() === 0) return;
    this.api.post('/api/ratings', { rideId: ride.id, rateeId: ride.driverId, rateeType: 'DRIVER', rating: this.stars() })
      .subscribe({ next: () => this.rated.set(true), error: () => this.rated.set(true) });
  }

  private geo = inject(GeoService);
  private connectivity = inject(ConnectivityService);
  @ViewChild('setter') setter?: LocationSetterComponent;
  @ViewChild('pickupSearch') pickupSearch?: PlaceSearchComponent;
  @ViewChild('destSearch') destSearch?: PlaceSearchComponent;
  readonly pendingDest = signal<PlaceResult | null>(null);
  readonly pickupLabel = signal('');
  readonly dropoffLabel = signal('');

  ngAfterViewInit(): void {
    const saved = this.geo.saved();
    if (saved) setTimeout(() => { this.map?.centerOn(saved.lat, saved.lng); this.setter?.useSaved(saved); }, 0);
    this.resumeActiveRide();
    this.loadUnpaid();
  }

  private loadUnpaid(): void {
    this.rideService.unsettledPayments().subscribe({
      next: (list) => {
        const due = (list ?? [])[0] ?? null;
        this.unpaid.set(due);
      },
      error: () => {},
    });
  }

  onUnpaidPaid(): void {
    setTimeout(() => this.unpaid.set(null), 6000);
  }

  private resumeActiveRide(): void {
    this.rideService.riderHistory().subscribe({
      next: (rides) => {
        if (this.ride()) return;
        const ride = (rides ?? []).find((r) => r.status === 'REQUESTED' || r.status === 'ACCEPTED' || r.status === 'IN_PROGRESS');
        if (!ride) return;
        this.setter?.hide();
        this.pickup = { lat: ride.pickupLat, lng: ride.pickupLng };
        this.dropoff = { lat: ride.dropoffLat, lng: ride.dropoffLng };
        this.map.setPickup(ride.pickupLat, ride.pickupLng);
        this.map.setDropoff(ride.dropoffLat, ride.dropoffLng);
        this.ride.set(ride);
        this.stage.set(ride.status === 'REQUESTED' ? 'requested' : 'active');
        this.startPolling(ride.id);
        if (ride.status !== 'REQUESTED') {
          this.ensureDriverCard(ride.id);
          this.ensurePlaceLabels(ride);
        }
        if (ride.status !== 'REQUESTED' && ride.driverId) this.trackDriver(ride.driverId);
        this.map.fitAll(0.4);
        this.rideService.route(ride.pickupLat, ride.pickupLng, ride.dropoffLat, ride.dropoffLng, ride.routeIndex).subscribe({
          next: (res) => { if (res?.route?.geometry?.length) this.map.drawRoute(res.route.geometry); },
          error: () => {},
        });
      },
      error: () => {},
    });
  }

  /** Suggestions rank places near the rider first (otherwise "Tahrir" finds Iraq before Cairo). */
  biasPoint(): { lat: number; lng: number } | null {
    return this.pickup ?? this.geo.saved();
  }

  locate(): void {
    this.setter?.locate();
  }

  onLocationPreview(fix: GeoFix): void {
    this.map.showMe(fix.lat, fix.lng, fix.accuracy);
  }

  onLocationDeclined(): void {
    this.map.clearAccuracy();
    (this.pickupSearch ?? this.destSearch)?.focus();
  }

  /** A location the user confirmed (or had saved) becomes the pickup. */
  onLocationChosen(c: ChosenLocation): void {
    this.map.clearAccuracy();
    this.setter?.hide();
    this.pickupLabel.set(c.label ?? '');
    this.setPickupPoint({ lat: c.lat, lng: c.lng });
  }

  private setPickupPoint(point: { lat: number; lng: number }): void {
    if (this.stage() === 'pickup') {
      this.onTap(point);
    } else if (this.stage() === 'dropoff') {
      this.pickup = point;
      this.map.setPickup(point.lat, point.lng);
    }
    this.map.centerOn(point.lat, point.lng);
  }

  onPickupPicked(place: PlaceResult): void {
    const point = { lat: place.lat, lng: place.lng };
    this.geo.save(point, place.displayName);
    this.pickupLabel.set(place.name);
    this.setter?.hide();
    this.setPickupPoint(point);
  }

  onDestinationPicked(place: PlaceResult): void {
    this.pendingDest.set(place);
    this.dropoffLabel.set(place.displayName || place.name);
    this.map.setDropoff(place.lat, place.lng);
    this.map.centerOn(place.lat, place.lng);
  }

  onDestEdited(): void {
    if (this.pendingDest()) {
      this.pendingDest.set(null);
      this.map.clearDropoff();
    }
  }

  confirmDestination(): void {
    const place = this.pendingDest();
    if (!place) return;
    if (!this.pickup) {
      // Confirming a destination without a pickup used to do nothing at all: no sheet, no message, no
      // request. Say what is missing and put the rider back on the step that fixes it.
      this.tripError.set('home.setPickupFirst');
      this.stage.set('pickup');
      this.setter?.showHint();
      return;
    }
    this.pendingDest.set(null);
    this.onTap({ lat: place.lat, lng: place.lng });
  }

  /** A tap on the map while choosing the pickup is the user telling us where they really are: remember it. */
  pickupCoords(): string {
    return this.pickup ? `${this.pickup.lat.toFixed(4)}, ${this.pickup.lng.toFixed(4)}` : '';
  }

  changePickup(): void {
    this.pendingDest.set(null);
    this.dropoff = null;
    this.dropoffLabel.set('');
    this.routeCoords = null;
    this.map.clearDropoff();
    this.map.drawRoute(null);
    this.tripError.set('');
    this.stage.set('pickup');
    setTimeout(() => this.setter?.showHint(), 0);
  }

  onMapTap(point: { lat: number; lng: number }): void {
    this.pendingDest.set(null);
    if (this.stage() === 'dropoff') this.dropoffLabel.set('');
    if (this.stage() === 'pickup') {
      this.setter?.hide();
      this.pickupLabel.set('');
      void this.geo.remember(point).then((label) => { if (label) this.pickupLabel.set(label); });
    }
    this.onTap(point);
  }

  onPickupMoved(point: { lat: number; lng: number }): void {
    this.pickup = point;
    this.pickupLabel.set('');
    void this.geo.remember(point).then((label) => { if (label) this.pickupLabel.set(label); });
    if (this.stage() === 'estimate' || this.stage() === 'vehicle') this.loadRouteAndEstimates();
  }

  closeEstimate(): void {
    if (this.stage() !== 'estimate' && this.stage() !== 'vehicle') return;
    this.requestError.set('');
    this.dropoff = null;
    this.dropoffLabel.set('');
    this.routeCoords = null;
    this.map.clearDropoff();
    this.map.drawRoute(null);
    this.offers.set([]);
    this.proposedFare.set(null);
    this.promo.set('');
    this.promoMessage.set('');
    this.pendingDest.set(null);
    this.stage.set('dropoff');
  }

  onTap(point: { lat: number; lng: number }): void {
    if (this.stage() === 'pickup') {
      this.pickup = point;
      this.map.setPickup(point.lat, point.lng);
      this.stage.set('dropoff');
    } else if (this.stage() === 'dropoff') {
      this.dropoff = point;
      if (!this.dropoffLabel()) {
        void this.geo.remember(point).then((label) => { if (label) this.dropoffLabel.set(label); });
      }
      this.map.setDropoff(point.lat, point.lng);
      this.loadRouteAndEstimates();
    }
  }

  private rejectTrip(messageKey: string): void {
    this.dropoff = null;
    this.routeCoords = null;
    this.routes.set([]);
    this.routeChoice.set(0);
    this.routeKm.set(0);
    this.routeMin.set(0);
    this.map.clearDropoff();
    this.map.drawRoute(null);
    this.tripError.set(messageKey);
    this.stage.set('dropoff');
  }

  private loadRouteAndEstimates(): void {
    if (!this.pickup || !this.dropoff) return;
    this.tripError.set('');
    this.routeKm.set(0);
    this.routeMin.set(0);
    if (straightKm(this.pickup, this.dropoff) < MIN_TRIP_KM) {
      this.rejectTrip('home.tooClose');
      return;
    }
    if (this.stage() === 'dropoff') this.stage.set('vehicle');
    const { pickup, dropoff } = this;
    this.rideService.route(pickup.lat, pickup.lng, dropoff.lat, dropoff.lng)
      .pipe(timeout(FARE_TIMEOUT_MS)).subscribe({
      next: (res) => {
        const route = res?.route;
        if (!route || !(route.distanceKm >= MIN_TRIP_KM)) {
          if (route) {
            this.rejectTrip('home.tooClose');
          } else {
            this.useEstimatedRoute(pickup, dropoff);
          }
          return;
        }
        const all = res.routes?.length ? res.routes.filter((r) => r.distanceKm >= MIN_TRIP_KM) : [route];
        this.routes.set(all.length ? all : [route]);
        this.applyRoute(0, true);
      },
      error: () => this.useEstimatedRoute(pickup, dropoff),
    });
  }

  selectRoute(index: number): void {
    if (index === this.routeChoice() || index < 0 || index >= this.routes().length) return;
    this.applyRoute(index, false);
  }

  private applyRoute(index: number, fit: boolean): void {
    const all = this.routes();
    const route = all[index];
    if (!route) return;
    this.routeChoice.set(index);
    this.routeKm.set(route.distanceKm);
    this.routeMin.set(route.durationMinutes);
    this.routeCoords = route.geometry;
    this.map.drawRoute(route.geometry);
    this.map.drawAlternatives(all.filter((_, i) => i !== index).map((r) => r.geometry));
    if (fit) this.map.fitAll(0.55);
    this.fetchEstimates();
  }

  private useEstimatedRoute(pickup: { lat: number; lng: number }, dropoff: { lat: number; lng: number }): void {
    const km = straightKm(pickup, dropoff) * 1.3;
    if (!(km >= MIN_TRIP_KM)) {
      this.rejectTrip('home.routeFailed');
      return;
    }
    const geometry: [number, number][] = [[pickup.lng, pickup.lat], [dropoff.lng, dropoff.lat]];
    this.routes.set([]);
    this.routeChoice.set(0);
    this.routeKm.set(km);
    this.routeMin.set(Math.max(1, (km / 35) * 60));
    this.routeCoords = geometry;
    this.map.drawRoute(geometry);
    this.map.fitAll(0.55);
    this.fetchEstimates();
  }

  retryEstimates(): void {
    this.fetchEstimates();
  }

  private fetchEstimates(): void {
    if (!this.pickup || !this.dropoff) return;
    const { pickup, dropoff } = this;
    const promoCode = this.promoBad() || !this.promo() ? undefined : this.promo();
    this.estimatesFailed.set(false);
    const calls = this.tiers().map((tier) =>
      this.rideService
        .estimate({
          pickupLat: pickup.lat, pickupLng: pickup.lng,
          dropoffLat: dropoff.lat, dropoffLng: dropoff.lng,
          vehicleType: tier.type,
          distanceKm: this.routeKm() || undefined,
          durationMin: this.routeMin() || undefined,
          promoCode,
        })
        .pipe(timeout(FARE_TIMEOUT_MS), catchError(() => of(undefined))),
    );
    forkJoin(calls).subscribe((estimates) => {
      this.tiers.update((list) => list.map((t, i) => ({ ...t, estimate: estimates[i] })));
      this.estimatesFailed.set(estimates.some((estimate) => !estimate));
    });
  }

  selectTier(type: string): void {
    this.selectedTier.set(type);
    this.requestError.set('');
  }

  continueFromVehicle(): void {
    if (this.routeKm() < MIN_TRIP_KM) return;
    this.requestError.set('');
    this.stage.set('estimate');
    setTimeout(() => this.map?.fitAll(0.55), 60);
  }

  changeVehicle(): void {
    this.requestError.set('');
    this.stage.set('vehicle');
    setTimeout(() => this.map?.fitAll(0.55), 60);
  }

  onProposedInput(value: string): void {
    const parsed = Number(value);
    this.proposedFare.set(value && Number.isFinite(parsed) && parsed > 0 ? parsed : null);
  }

  applySuggested(input: HTMLInputElement): void {
    const suggested = this.suggestedFare();
    if (suggested === null) return;
    input.value = String(suggested);
    this.proposedFare.set(suggested);
  }

  counterFare(value: string): void {
    const ride = this.ride();
    const parsed = Number(value);
    if (!ride || !value || !Number.isFinite(parsed) || parsed <= 0) return;
    this.proposedFare.set(parsed);
    this.rideService.updateProposedFare(ride.id, parsed).subscribe({ error: () => {} });
  }

  acceptOffer(offerId: string): void {
    const ride = this.ride();
    if (!ride) return;
    this.rideService.acceptOffer(ride.id, offerId).subscribe({
      next: () => this.refreshOffers(ride.id),
      error: () => {},
    });
  }

  declineOffer(offerId: string): void {
    const ride = this.ride();
    if (!ride) return;
    this.rideService.declineOffer(ride.id, offerId).subscribe({
      next: () => this.refreshOffers(ride.id),
      error: () => {},
    });
  }

  private refreshOffers(rideId: string): void {
    this.rideService.offers(rideId).subscribe({
      next: (offers) => this.offers.set(offers),
      error: () => {},
    });
  }

  applyPromo(code: string): void {
    const trimmed = code.trim();
    if (!trimmed) {
      this.promo.set('');
      this.promoMessage.set('');
      this.promoBad.set(false);
      this.fetchEstimates();
      return;
    }
    this.rideService.validatePromo(trimmed).subscribe({
      next: (res) => {
        this.promoBad.set(!res.valid);
        this.promoMessage.set(res.valid ? `${res.code} ${this.i18n.t('promo.applied')}` : this.i18n.t('promo.invalid'));
        this.promo.set(res.valid ? res.code : '');
        this.fetchEstimates();
      },
      error: () => {
        this.promoBad.set(true);
        this.promoMessage.set(this.i18n.t('promo.invalid'));
      },
    });
  }

  requestRide(): void {
    if (!this.pickup || !this.dropoff || this.requesting() || this.routeKm() < MIN_TRIP_KM) return;
    if (!this.pickupLabel() || !this.dropoffLabel()) {
      this.requesting.set(true);
      const pickup = this.pickup;
      const dropoff = this.dropoff;
      const lookups: Promise<unknown>[] = [];
      if (!this.pickupLabel()) lookups.push(this.geo.remember(pickup).then((label) => { if (label) this.pickupLabel.set(label); }));
      if (!this.dropoffLabel()) lookups.push(this.geo.remember(dropoff).then((label) => { if (label) this.dropoffLabel.set(label); }));
      Promise.all(lookups).then(
        () => { this.requesting.set(false); this.sendRequest(); },
        () => { this.requesting.set(false); this.sendRequest(); },
      );
      return;
    }
    this.sendRequest();
  }

  private sendRequest(): void {
    if (!this.pickup || !this.dropoff) return;
    this.requesting.set(true);
    this.requestError.set('');
    this.rideService
      .request({
        pickupLat: this.pickup.lat, pickupLng: this.pickup.lng,
        dropoffLat: this.dropoff.lat, dropoffLng: this.dropoff.lng,
        pickupAddress: this.pickupLabel().trim() || this.pickupCoords(),
        pickupAddressLanguage: languageOf(this.pickupLabel()) ?? this.i18n.lang(),
        dropoffAddress: this.dropoffLabel().trim() || `${this.dropoff.lat.toFixed(4)}, ${this.dropoff.lng.toFixed(4)}`,
        dropoffAddressLanguage: languageOf(this.dropoffLabel()) ?? this.i18n.lang(),
        tripDurationMinutes: this.routeMin() > 0 ? Math.round(this.routeMin()) : undefined,
        vehicleType: this.selectedTier(),
        searchRadiusKm: 10,
        proposedFare: this.proposedFare() ?? undefined,
        routeIndex: this.routes().length > 1 ? this.routeChoice() : undefined,
        estimatedFare: this.suggestedFare() ?? undefined,
        distanceKm: this.routeKm() > 0 ? Math.round(this.routeKm() * 10) / 10 : undefined,
        promoCode: this.promoBad() || !this.promo() ? undefined : this.promo(),
      })
      .subscribe({
        next: (ride) => {
          this.requesting.set(false);
          this.ride.set(ride);
          this.stage.set('requested');
          this.searchLong.set(false);
          clearTimeout(this.searchTimer);
          this.searchTimer = setTimeout(() => this.searchLong.set(true), 60000);
          this.startPolling(ride.id);
        },
        error: (err) => {
          this.requesting.set(false);
          this.requestError.set(err?.status === 503 ? 'home.noDriversOfType' : err?.status === 409 ? 'home.activeRideExists' : 'home.requestFailed');
        },
      });
  }

  /**
   * Applies one ride state to the screen. The poll and the socket both land here, so the screen
   * cannot behave differently depending on which one delivered the change. `complete` says this
   * object is the ride as the API has it: a socket frame carries only the status change, and a trip
   * that ends on the socket would otherwise stop the poll while the fare and the early-end reason
   * were still missing from it.
   */
  private applyRide(ride: Ride, complete = true): void {
    console.debug('[applyRide]', ride.id, ride.status, complete ? 'complete' : 'status-only');
    this.ride.set(ride);
    if (ride.status === 'REQUESTED') this.refreshOffers(ride.id);
    if (ride.status === 'ACCEPTED' || ride.status === 'IN_PROGRESS') {
      this.stage.set('active');
      this.ensureDriverCard(ride.id);
      this.ensurePlaceLabels(ride);
      if (ride.driverId) this.trackDriver(ride.driverId);
    } else if (ride.status === 'COMPLETED') {
      this.stage.set('done');
      if (complete) this.stopPolling();
      setTimeout(() => this.map?.fitAll(0.5), 300);
    } else if (ride.status === 'CANCELLED') {
      this.stopPolling();
      this.reset();
    }
  }

  /**
   * The event carries the transition; the ride itself is the API's to state. Called when the screen
   * has just moved on a status-only frame and the poll is about to stop, so the receipt it is showing
   * gets its total and its early-end reason. The poll is still running until this lands, so a failed
   * read reconciles on its next tick instead of leaving the receipt blank.
   */
  private reconcile(rideId: string): void {
    this.rideService.get(rideId).subscribe({
      next: (full) => {
        if (full?.id !== rideId) return;
        this.applyRide(full, full.status === 'COMPLETED');
      },
      error: () => {},
    });
  }

  /**
   * A tab in the background has its timers throttled and can have its socket suspended, so a trip
   * that started while the rider was away can be missed until the next poll tick. Re-read the ride
   * the moment the tab comes back instead of waiting for it.
   */
  @HostListener('document:visibilitychange')
  onTabVisible(): void {
    if (document.visibilityState === 'visible' && this.ride()) this.refreshNow();
  }

  refreshNow(): void {
    const ride = this.ride();
    if (!ride) return;
    this.rideService.get(ride.id).subscribe({
      next: (fresh) => {
        this.refreshFailed.set(false);
        this.applyRide(fresh);
      },
      error: () => this.refreshFailed.set(true),
    });
  }

  private startPolling(rideId: string): void {
    this.stopPolling();
    // A tick that has not answered by the next one is cancelled, so a poll that hangs would leave the
    // screen frozen with no message at all. Each tick is bounded on its own and reports the failure,
    // which is what raises the connection banner.
    this.pollSub = interval(POLL_INTERVAL_MS)
      .pipe(
        switchMap(() =>
          this.rideService.get(rideId).pipe(
            timeout(POLL_TIMEOUT_MS),
            catchError(() => {
              this.refreshFailed.set(true);
              return EMPTY;
            }),
          ),
        ),
      )
      .subscribe({
        next: (ride) => {
          this.refreshFailed.set(false);
          this.applyRide(ride);
        },
      });
    // The poll is the safety net, not the carrier: the server already sends the rider a notification
    // for every ride transition, so the screen follows the trip the moment the event arrives. The
    // event itself carries the new state - re-reading the ride over REST here would put the screen
    // back behind the network, which is the very thing this replaces - and the poll reconciles
    // anything the event did not carry (a driver id, a fare) on its next tick.
    this.socketSub = this.notifications.incoming$.subscribe((n) => {
      const status = STATUS_FROM_EVENT[n.type];
      const current = this.ride();
      // Diagnostic, test-only: the guard below is the whole socket path, so it has to say which
      // clause rejected the event rather than fail silently.
      console.debug('[ride-socket]', n.type, 'wanted=', status ?? 'none', 'current=', current?.status ?? 'no-ride',
        'id-match=', current?.id === rideId, 'same=', current?.status === status);
      if (!status || !current || current.id !== rideId || current.status === status) return;
      this.applyRide({ ...current, status }, false);
      // A finished trip is the one transition with no next poll tick to fill in the rest: the frame
      // says COMPLETED, the receipt needs the fare and whether the driver ended it short.
      if (status === 'COMPLETED') this.reconcile(rideId);
      // Diagnostic, test-only: whether the state reached the DOM a tick later. This is what separates
      // "the handler never ran" from "the state changed and the view did not re-render".
      setTimeout(() => {
        const sheet = (document.querySelector('.sheet')?.textContent ?? '').trim().slice(0, 60);
        const cancel = document.querySelectorAll('[data-testid=cancel-ride]').length;
        console.debug('[ride-socket] dom-after', n.type, 'cancelControls=', cancel, 'sheet=', sheet);
      }, 0);
    });
  }

  private driverPoll?: Subscription;

  private trackDriver(driverId: string): void {
    if (this.driverPoll) return;
    this.driverPoll = interval(2500)
      .pipe(switchMap(() => this.api.get<{ lat: number; lng: number }>(`/api/location/${driverId}`)))
      .subscribe({
        next: (loc) => {
          // A driver with no position yet is not a driver at (0, 0): routing from a missing point
          // produced "10,471 min away" on the rider's sheet, and an ETA the screen cannot justify is
          // worse than no ETA at all. The poll keeps running and the first real position fills it in.
          if (!Number.isFinite(loc?.lat) || !Number.isFinite(loc?.lng)) return;
          this.map.setDriver(loc.lat, loc.lng);
          const ride = this.ride();
          const target = ride?.status === 'IN_PROGRESS' ? this.dropoff : this.pickup;
          if (ride?.status === 'ACCEPTED' && this.pickup) {
            this.driverNear.set(straightKm(loc, this.pickup) < 0.15);
          }
          if (target) {
            this.rideService.route(loc.lat, loc.lng, target.lat, target.lng).subscribe({
              next: (res) => {
                this.etaMin.set(res.route.durationMinutes);
                if (ride?.status === 'ACCEPTED') this.map.drawApproach(res.route.geometry ?? null);
              },
              error: () => {},
            });
          }
        },
        error: () => {},
      });
  }

  private ensureDriverCard(rideId: string): void {
    if (this.driverCardRideId === rideId) return;
    this.driverCardRideId = rideId;
    this.driverCardLoading.set(true);
    this.rideService.driverCard(rideId).subscribe({
      next: (card) => {
        this.driverCard.set(card);
        this.driverCardLoading.set(false);
      },
      error: () => {
        this.driverCard.set(null);
        this.driverCardLoading.set(false);
      },
    });
  }

  private ensurePlaceLabels(ride: Ride): void {
    if (this.labelsRideId === ride.id) return;
    this.labelsRideId = ride.id;
    const lang = this.i18n.lang();
    const ownPickup = this.pickupLabel();
    void Promise.all([
      this.addresses.label(ride.pickupLat, ride.pickupLng, lang).catch(() => null),
      this.addresses.label(ride.dropoffLat, ride.dropoffLng, lang).catch(() => null),
    ]).then(([from, to]) => {
      const ends = resolveRouteEnds(
        ownPickup || ride.pickupAddress, from?.text ?? '',
        ride.dropoffAddress, to?.text ?? '',
        lang,
      );
      this.pickupText.set(ends.from || this.coordsOf(ride.pickupLat, ride.pickupLng));
      this.dropoffText.set(ends.to || this.coordsOf(ride.dropoffLat, ride.dropoffLng));
      this.pickupFallback.set(from?.fallback ? from.language : null);
      this.dropoffFallback.set(to?.fallback ? to.language : null);
    });
  }

  private coordsOf(lat: number, lng: number): string {
    return `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
  }

  toggleQuickMessages(): void {
    this.quickMessagesOpen.update((open) => !open);
  }

  quickMessages(): { key: string; text: string }[] {
    return ['home.qmAtPickup', 'home.qmWait', 'home.qmWhere'].map((key) => ({ key, text: this.i18n.t(key) }));
  }

  private driverDigits(): string {
    return (this.driverCard()?.phone ?? '').replace(/[^\d+]/g, '');
  }

  callHref(): string {
    const phone = this.driverDigits();
    return phone ? `tel:${phone}` : '';
  }

  smsHref(text: string): string {
    const phone = this.driverDigits();
    if (!phone) return '';
    return text ? `sms:${phone}?body=${encodeURIComponent(text)}` : `sms:${phone}`;
  }

  whatsappHref(): string {
    const phone = this.driverDigits().replace(/^\+/, '');
    return phone ? `https://wa.me/${phone}` : '';
  }

  cancelRide(): void {
    const ride = this.ride();
    if (!ride) return;
    this.cancelError.set('');
    this.rideService.cancel(ride.id, 'Changed my mind').subscribe({
      next: () => this.reset(),
      error: (e) => this.cancelError.set(this.i18n.api(e, 'home.cancelFailed')),
    });
  }

  endedReasonKey(): string {
    const reason = this.ride()?.endReason;
    return reason === 'BREAKDOWN' ? 'drv.endBreakdown'
      : reason === 'ROAD_CLOSED' ? 'drv.endRoadClosed'
      : reason === 'RIDER_REQUESTED' ? 'drv.endRiderAsked'
      : 'drv.endOther';
  }

  pay(): void {
    const ride = this.ride();
    if (!ride || this.paying() || this.paid()) return;
    this.paying.set(true);
    this.payError.set('');
    this.waitForPayment(ride.id, PAYMENT_WAIT_ATTEMPTS);
  }

  private waitForPayment(rideId: string, attemptsLeft: number): void {
    this.rideService.myPayments().pipe(timeout(PAY_TIMEOUT_MS)).subscribe({
      next: (page) => {
        const payment = page.content.find((p) => p.rideId === rideId);
        if (payment) {
          this.preparingPayment.set(false);
          this.chargePayment(payment);
          return;
        }
        if (attemptsLeft > 0) {
          this.preparingPayment.set(true);
          setTimeout(() => this.waitForPayment(rideId, attemptsLeft - 1), PAYMENT_WAIT_MS);
          return;
        }
        this.preparingPayment.set(false);
        this.paying.set(false);
        this.payError.set(this.i18n.t('pay.notReady'));
      },
      error: (e) => {
        if (attemptsLeft > 0) {
          this.preparingPayment.set(true);
          setTimeout(() => this.waitForPayment(rideId, attemptsLeft - 1), PAYMENT_WAIT_MS);
          return;
        }
        this.preparingPayment.set(false);
        this.paying.set(false);
        this.payError.set(this.payMessage(e, 'pay.failed'));
      },
    });
  }

  private chargePayment(payment: { id: string }): void {
    const fail = (err?: unknown, key = 'pay.failed') => {
      this.paying.set(false);
      this.payError.set(this.payMessage(err, key));
    };
    this.rideService.charge(payment.id).pipe(timeout(PAY_TIMEOUT_MS)).subscribe({
      next: (chargeRes) => {
        if (chargeRes.gateway === 'stripe' && chargeRes.clientSecret) {
          this.rideService.paymentConfig().pipe(timeout(PAY_TIMEOUT_MS)).subscribe({
            next: (cfg) => {
              this.paying.set(false);
              if (cfg.publishableKey) {
                this.stripeSession.set({
                  clientSecret: chargeRes.clientSecret!,
                  publishableKey: cfg.publishableKey,
                  paymentId: payment.id,
                  amount: chargeRes.amount,
                  currency: chargeRes.currency,
                });
              } else {
                this.payError.set(this.i18n.t('pay.noKey'));
              }
            },
            error: (e) => fail(e),
          });
        } else {
          this.confirm(payment.id);
        }
      },
      error: (e) => fail(e),
    });
  }

  private payMessage(err: unknown, key: string): string {
    if (err instanceof TimeoutError) return this.i18n.t('pay.timeout');
    return this.i18n.api(err, key);
  }

  private confirm(paymentId: string): void {
    this.rideService.confirmSimulated(paymentId).pipe(timeout(PAY_TIMEOUT_MS)).subscribe({
      next: () => {
        this.paying.set(false);
        this.showReceipt();
      },
      error: (e) => {
        this.paying.set(false);
        this.payError.set(this.payMessage(e, 'pay.failed'));
      },
    });
  }

  onStripePaid(): void {
    this.stripeSession.set(null);
    this.showReceipt();
  }

  onStripeFailed(message: string): void {
    this.stripeSession.set(null);
    if (message) this.payError.set(message);
  }

  private showReceipt(): void {
    this.paid.set(true);
    const ride = this.ride();
    if (ride) {
      this.rideService.receipt(ride.id).subscribe({
        next: (r) => this.receipt.set(this.i18n.receiptLine(r)),
        error: () => {},
      });
    }
  }

  reset(): void {
    this.stopPolling();
    this.ride.set(null);
    this.pickup = null;
    this.map?.clearPickup();
    this.map?.clearDropoff();
    this.map?.clearDriver();
    this.map?.drawApproach(null);
    this.stars.set(0);
    this.rated.set(false);
    this.dropoff = null;
    this.routeCoords = null;
    this.stage.set('pickup');
    this.driverCard.set(null);
    this.driverCardRideId = '';
    this.labelsRideId = '';
    this.pickupText.set('');
    this.dropoffText.set('');
    this.driverNear.set(false);
    this.quickMessagesOpen.set(false);
    if (this.geo.saved()) setTimeout(() => this.setter?.useSaved(), 0);
    this.offers.set([]);
    this.proposedFare.set(null);
    this.etaMin.set(null);
    this.paid.set(false);
    this.receipt.set('');
    this.promo.set('');
    this.promoMessage.set('');
    this.router.navigateByUrl('/');
  }

  private stopPolling(): void {
    this.socketSub?.unsubscribe();
    this.socketSub = undefined;
    this.pollSub?.unsubscribe();
    this.pollSub = undefined;
    this.driverPoll?.unsubscribe();
    this.driverPoll = undefined;
  }

  ngOnDestroy(): void {
    this.stopPolling();
    clearTimeout(this.searchTimer);
  }
}
