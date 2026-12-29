import { I18nService } from '../../core/i18n.service';
import { AfterViewInit, Component, OnDestroy, ViewChild, inject, signal, computed } from '@angular/core';
import { DecimalPipe, NgTemplateOutlet } from '@angular/common';
import { Router } from '@angular/router';
import { catchError, forkJoin, of, Subscription, TimeoutError, interval, switchMap, timeout } from 'rxjs';

const PAYMENT_WAIT_ATTEMPTS = 10;
const PAYMENT_WAIT_MS = 1000;
const PAY_TIMEOUT_MS = 25000;
import { MapComponent } from '../../shared/map/map.component';
import { DriverHomeComponent } from '../driver/driver-home.component';
import { ProfileService } from '../../core/profile.service';
import { RideService } from '../../core/ride.service';
import { TPipe } from '../../shared/t.pipe';
import { CurPipe } from '../../shared/cur.pipe';
import { FareEstimate, FareOffer, PlaceResult, Ride } from '../../core/models';
import { StripeSheetComponent } from '../pay/stripe-sheet.component';
import { ApiService } from '../../core/api.service';
import { GeoFix, GeoService } from '../../core/geo.service';
import { LocationSetterComponent, ChosenLocation } from '../../shared/location-setter/location-setter.component';
import { PlaceSearchComponent } from '../../shared/place-search/place-search.component';

type Stage = 'pickup' | 'dropoff' | 'vehicle' | 'estimate' | 'requested' | 'active' | 'done';

interface TierOption {
  type: string;
  label: string;
  blurb: string;
  capacity: number;
  estimate?: FareEstimate;
}

const MIN_TRIP_KM = 0.1;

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

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [NgTemplateOutlet, CurPipe, MapComponent, PlaceSearchComponent, LocationSetterComponent, DriverHomeComponent, TPipe, DecimalPipe, StripeSheetComponent],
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
    @if (isDriver()) {
      <app-driver-home />
    } @else {
    <app-map #map (tapped)="onMapTap($event)" (pickupMoved)="onPickupMoved($event)" />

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
        <button type="button" class="ghost danger" (click)="cancelRide()">{{ 'home.cancelRide' | t }}</button>
        @if (cancelError()) {
          <span class="trip-error" role="alert" data-testid="cancel-error">{{ cancelError() }}</span>
        }
      </div>
    }

    @if (stage() === 'active') {
      <div class="sheet small">
        <h2>{{ (ride()?.status === 'IN_PROGRESS' ? 'home.onTrip' : 'home.driverOnWay') | t }}</h2>
        @if (etaMin() !== null) {
          <p class="eta">{{ etaMin() | number: '1.0-0' }} {{ 'home.eta' | t }}</p>
        }
        @if (ride()?.status === 'ACCEPTED') {
          <button type="button" class="ghost danger" (click)="cancelRide()">{{ 'home.cancelRide' | t }}</button>
        @if (cancelError()) {
          <span class="trip-error" role="alert" data-testid="cancel-error">{{ cancelError() }}</span>
        }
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
      background: var(--bg); border: 1px solid var(--line); color: var(--text);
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
      background: linear-gradient(135deg, var(--brand), var(--brand-strong));
      color: #fff; font-weight: 700; font-size: 15px;
      box-shadow: 0 10px 26px rgba(79, 124, 255, 0.35);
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
      background: var(--bg); border: 1px solid var(--line); color: var(--text); font-size: 13.5px;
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
  private i18n = inject(I18nService);
  private profileService = inject(ProfileService);

  readonly isDriver = () => this.profileService.profile()?.role === 'DRIVER';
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
  readonly preparingPayment = signal(false);
  readonly stripeSession = signal<{ clientSecret: string; publishableKey: string; paymentId: string; amount: number; currency: string } | null>(null);
  readonly paid = signal(false);
  readonly receipt = signal('');
  readonly proposedFare = signal<number | null>(null);
  readonly offers = signal<FareOffer[]>([]);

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
  @ViewChild('setter') setter?: LocationSetterComponent;
  @ViewChild('pickupSearch') pickupSearch?: PlaceSearchComponent;
  @ViewChild('destSearch') destSearch?: PlaceSearchComponent;
  readonly pendingDest = signal<PlaceResult | null>(null);
  readonly pickupLabel = signal('');

  ngAfterViewInit(): void {
    const saved = this.geo.saved();
    if (saved) setTimeout(() => { this.map?.centerOn(saved.lat, saved.lng); this.setter?.useSaved(saved); }, 0);
    this.resumeActiveRide();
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
    this.routeCoords = null;
    this.map.clearDropoff();
    this.map.drawRoute(null);
    this.tripError.set('');
    this.stage.set('pickup');
    setTimeout(() => this.setter?.showHint(), 0);
  }

  onMapTap(point: { lat: number; lng: number }): void {
    this.pendingDest.set(null);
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
    this.rideService.route(pickup.lat, pickup.lng, dropoff.lat, dropoff.lng).subscribe({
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
        .pipe(catchError(() => of(undefined))),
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
    this.requesting.set(true);
    this.requestError.set('');
    this.rideService
      .request({
        pickupLat: this.pickup.lat, pickupLng: this.pickup.lng,
        dropoffLat: this.dropoff.lat, dropoffLng: this.dropoff.lng,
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

  private startPolling(rideId: string): void {
    this.stopPolling();
    this.pollSub = interval(3000)
      .pipe(switchMap(() => this.rideService.get(rideId)))
      .subscribe({
        next: (ride) => {
          const prev = this.ride()?.status;
          this.ride.set(ride);
          if (ride.status === 'REQUESTED') this.refreshOffers(ride.id);
          if (ride.status === 'ACCEPTED' || ride.status === 'IN_PROGRESS') {
            this.stage.set('active');
            if (ride.driverId) this.trackDriver(ride.driverId);
          } else if (ride.status === 'COMPLETED') {
            this.stage.set('done');
            this.stopPolling();
            setTimeout(() => this.map?.fitAll(0.5), 300);
          } else if (ride.status === 'CANCELLED') {
            this.stopPolling();
            this.reset();
          }
          void prev;
        },
        error: () => {},
      });
  }

  private driverPoll?: Subscription;

  private trackDriver(driverId: string): void {
    if (this.driverPoll) return;
    this.driverPoll = interval(2500)
      .pipe(switchMap(() => this.api.get<{ lat: number; lng: number }>(`/api/location/${driverId}`)))
      .subscribe({
        next: (loc) => {
          this.map.setDriver(loc.lat, loc.lng);
          const target = this.ride()?.status === 'IN_PROGRESS' ? this.dropoff : this.pickup;
          if (target) {
            this.rideService.route(loc.lat, loc.lng, target.lat, target.lng).subscribe({
              next: (res) => this.etaMin.set(res.route.durationMinutes),
              error: () => {},
            });
          }
        },
        error: () => {},
      });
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
    this.stars.set(0);
    this.rated.set(false);
    this.dropoff = null;
    this.routeCoords = null;
    this.stage.set('pickup');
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
