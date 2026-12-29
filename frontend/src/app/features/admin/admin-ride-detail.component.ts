import { Component, OnInit, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AdminActionOutcome, AdminMoneyAuditRow, AdminPayment, AdminRideDetail, AdminService, AdminUserRow } from '../../core/admin.service';
import { I18nService } from '../../core/i18n.service';
import { PlaceService } from '../../core/place.service';
import { ToastService } from '../../core/toast.service';
import { TPipe } from '../../shared/t.pipe';
import { CurPipe } from '../../shared/cur.pipe';
import { LDatePipe } from '../../shared/ldate.pipe';
import { ADMIN_STYLES } from './admin.styles';
import { AdminAddressComponent } from './admin-address.component';

type ActionKind = 'complete' | 'cancel' | 'release';

@Component({
  selector: 'app-admin-ride-detail',
  standalone: true,
  imports: [DecimalPipe, RouterLink, TPipe, CurPipe, LDatePipe, AdminAddressComponent],
  template: `
    <a class="back" routerLink="/admin/rides" data-testid="ride-back">‹ {{ 'admin.tabRides' | t }}</a>
    @if (loading()) {
      <p class="empty">{{ 'common.loading' | t }}…</p>
    } @else if (!detail()) {
      <p class="empty">{{ 'admin.rideNotFound' | t }}</p>
    } @else {
      @if (detail(); as d) {
        <header class="ride-head">
          <div>
            <span class="pill" [class]="'pill ' + d.ride.status" data-testid="ride-status">{{ 'status.' + d.ride.status | t }}</span>
            <h1 class="mono" data-testid="ride-id">{{ d.ride.id }}</h1>
            <p class="sub">{{ d.ride.requestedAt | ldate: 'dateTime': true }} · {{ vehicleLabel(d.ride.vehicleType) }}</p>
          </div>
        </header>

        <div class="actions">
          @if (d.ride.status === 'IN_PROGRESS') {
            <button type="button" class="btn primary" (click)="ask('complete')" data-testid="action-complete">{{ 'admin.forceComplete' | t }}</button>
          }
          @if (d.ride.status !== 'COMPLETED' && d.ride.status !== 'CANCELLED') {
            <button type="button" class="btn danger" (click)="ask('cancel')" data-testid="action-cancel">{{ 'admin.forceCancel' | t }}</button>
          }
          @if (d.ride.driverId && (d.ride.status === 'ACCEPTED' || d.ride.status === 'IN_PROGRESS')) {
            <button type="button" class="btn" (click)="ask('release')" data-testid="action-release">{{ 'admin.releaseDriver' | t }}</button>
          } @else if (d.ride.driverId) {
            <span class="sub" data-testid="no-driver-held">{{ 'admin.driverNotHeld' | t }}</span>
          }
        </div>

        @if (openRideId()) {
          <div class="notice" data-testid="release-notice">
            {{ 'admin.releaseOpenRide' | t }}
            <a [routerLink]="['/admin/rides', openRideId()]" class="mono">{{ shortId(openRideId()) }}</a>
          </div>
        }

        <div class="grid-2">
          <section class="panel">
            <h2>{{ 'admin.people' | t }}</h2>
            <dl class="kv">
              <dt>{{ 'admin.rider' | t }}</dt>
              <dd data-testid="ride-rider">
                {{ name(d.ride.riderId) }}
                @if (contact(d.ride.riderId); as phone) { <span class="contact" dir="ltr">{{ phone }}</span> }
              </dd>
              <dt>{{ 'admin.driver' | t }}</dt>
              <dd data-testid="ride-driver">
                @if (d.ride.driverId) {
                  {{ name(d.ride.driverId) }}
                  @if (contact(d.ride.driverId); as phone) { <span class="contact" dir="ltr">{{ phone }}</span> }
                } @else { {{ 'admin.noDriver' | t }} }
              </dd>
            </dl>
          </section>

          <section class="panel">
            <h2>
              {{ 'admin.route' | t }}
              @if (!pickupKnown() || !dropoffKnown()) {
                <button type="button" class="link-btn" (click)="resolvePlaces()" data-testid="route-retry">{{ 'admin.retryPlace' | t }}</button>
              }
            </h2>
            <dl class="kv">
              <dt>{{ 'admin.pickup' | t }}</dt>
              <dd class="route">
                <span data-testid="ride-pickup-label"><app-admin-address [label]="pickupKnown() ? pickupLabel() : ''" /></span>
                <span class="coords mono" dir="ltr" data-testid="ride-pickup-coords">{{ coords(d.ride.pickupLat, d.ride.pickupLng) }}</span>
              </dd>
              <dt>{{ 'admin.dropoff' | t }}</dt>
              <dd class="route">
                <span data-testid="ride-dropoff-label"><app-admin-address [label]="dropoffKnown() ? dropoffLabel() : ''" /></span>
                <span class="coords mono" dir="ltr" data-testid="ride-dropoff-coords">{{ coords(d.ride.dropoffLat, d.ride.dropoffLng) }}</span>
              </dd>
              <dt>{{ 'admin.distance' | t }}</dt>
              <dd>{{ d.ride.distanceKm !== null ? (d.ride.distanceKm | number: '1.0-2') : '—' }}</dd>
            </dl>
          </section>

          <section class="panel">
            <h2>{{ 'admin.fareBreakdown' | t }}</h2>
            <dl class="kv">
              <dt>{{ 'admin.estimated' | t }}</dt>
              <dd>{{ money(d.ride.estimatedFare, d.ride.currency) }}</dd>
              <dt>{{ 'admin.negotiated' | t }}</dt>
              <dd>{{ money(d.negotiatedAmount, d.ride.currency) }}</dd>
              <dt>{{ 'admin.final' | t }}</dt>
              <dd data-testid="ride-fare">{{ money(d.ride.fareTotal, d.ride.currency) }}</dd>
              @if (d.promoCode) {
                <dt>{{ 'admin.promo' | t }}</dt>
                <dd class="mono">{{ d.promoCode }}</dd>
              }
            </dl>
          </section>

          <section class="panel">
            <h2>{{ 'admin.payment' | t }}</h2>
            @if (payment(); as p) {
              <dl class="kv">
                <dt>{{ 'admin.paymentState' | t }}</dt>
                <dd><span class="pill" [class]="'pill ' + p.status" data-testid="ride-payment">{{ p.status }}</span></dd>
                <dt>{{ 'admin.amount' | t }}</dt>
                <dd>{{ p.amount | number: '1.2-2' }} {{ p.currency | cur }}</dd>
                <dt>{{ 'admin.paidAt' | t }}</dt>
                <dd>{{ p.createdAt | ldate: 'dateTime': true }}</dd>
              </dl>
              @if (paymentAudit().length > 0) {
                <div style="margin-top: 10px;" data-testid="ride-payment-audit">
                  @for (entry of paymentAudit(); track entry.id) {
                    <div class="audit-item">
                      <div class="top">
                        <strong>{{ actionLabel(entry.action) }}</strong>
                        <span class="meta">{{ entry.createdAt | ldate: 'dateTime': true }}</span>
                      </div>
                      <div class="reason" dir="auto">{{ entry.reason }}</div>
                      <div class="meta">{{ entry.actorEmail }}</div>
                    </div>
                  }
                </div>
              }
              @if (p.status === 'SUCCEEDED') {
                <button type="button" class="btn danger" style="margin-top: 12px;" (click)="askRefund()" data-testid="ride-refund">{{ 'admin.refund' | t }}</button>
              } @else if (p.status === 'REFUNDED') {
                <p class="sub" style="margin-top: 10px;" data-testid="ride-refunded">{{ 'admin.refundedNote' | t }}</p>
              }
            } @else {
              <p class="sub" data-testid="ride-payment-none">{{ 'admin.noPayment' | t }}</p>
            }
            @if (d.ride.cancellationReason) {
              <h2 style="margin-top: 14px;">{{ 'admin.cancellation' | t }}</h2>
              <p class="sub">{{ d.ride.cancelledBy }} · {{ d.ride.cancellationReason }}</p>
            }
          </section>
        </div>

        <section class="panel">
          <h2>{{ 'admin.timeline' | t }}</h2>
          <ul class="timeline" data-testid="ride-timeline">
            @for (step of d.timeline; track $index) {
              <li>
                <div class="step">{{ stepLabel(step.status) }}</div>
                <div class="meta">{{ step.at | ldate: 'dateTime': true }} · {{ actorLabel(step.actor) }}</div>
                @if (step.note) { <div class="note" dir="auto">{{ step.note }}</div> }
              </li>
            }
          </ul>
        </section>

        <section class="panel">
          <h2>{{ 'admin.adminActions' | t }}</h2>
          @if (d.adminActions.length === 0) {
            <p class="sub">{{ 'admin.auditEmpty' | t }}</p>
          } @else {
            @for (entry of d.adminActions; track entry.id) {
              <div class="audit-item">
                <div class="top">
                  <strong>{{ actionLabel(entry.action) }}</strong>
                  <span class="meta">{{ entry.createdAt | ldate: 'dateTime': true }}</span>
                </div>
                <div class="reason">{{ entry.reason }}</div>
                <div class="meta">{{ entry.actorEmail }}</div>
              </div>
            }
          }
        </section>
      }
    }

    @if (refunding()) {
      <div class="sheet-backdrop" (click)="closeRefund()">
        <div class="sheet" (click)="$event.stopPropagation()" role="dialog" aria-modal="true" data-testid="refund-sheet">
          <h3>{{ 'admin.refundTitle' | t }}</h3>
          <p class="hint">{{ 'admin.refundHint' | t }}</p>
          <label class="field">
            <span>{{ 'admin.reason' | t }}</span>
            <textarea [value]="refundReason()" (input)="refundReason.set(value($event))" data-testid="refund-reason"></textarea>
          </label>
          <div class="actions">
            <button type="button" class="btn" (click)="closeRefund()" data-testid="refund-dismiss">{{ 'common.cancel' | t }}</button>
            <button type="button" class="btn danger" [disabled]="!refundReason().trim() || submitting()" (click)="submitRefund()" data-testid="refund-confirm">{{ 'admin.confirm' | t }}</button>
          </div>
        </div>
      </div>
    }

    @if (pending(); as kind) {
      <div class="sheet-backdrop" (click)="closeSheet()">
        <div class="sheet" (click)="$event.stopPropagation()" role="dialog" aria-modal="true" data-testid="action-sheet">
          <h3>{{ sheetTitle(kind) }}</h3>
          <p class="hint">{{ 'admin.reasonHint' | t }}</p>
          <label class="field">
            <span>{{ 'admin.reason' | t }}</span>
            <textarea [value]="reason()" (input)="reason.set(value($event))" data-testid="action-reason"></textarea>
          </label>
          <div class="actions">
            <button type="button" class="btn" (click)="closeSheet()" data-testid="action-dismiss">{{ 'common.cancel' | t }}</button>
            <button type="button" class="btn primary" [disabled]="!reason().trim() || submitting()" (click)="submit()" data-testid="action-confirm">{{ 'admin.confirm' | t }}</button>
          </div>
        </div>
      </div>
    }
  `,
  styles: [ADMIN_STYLES + `
    .back { display: inline-block; margin-bottom: 10px; color: var(--text-dim); text-decoration: none; font-size: 13px; font-weight: 600; }
    .ride-head h1 { font-size: 16px; margin: 8px 0 0; overflow-wrap: anywhere; }
    .actions { display: flex; flex-wrap: wrap; gap: 8px; margin: 14px 0 16px; }
    .notice {
      background: var(--warn); color: #1b1200; border-radius: var(--radius-sm);
      padding: 10px 12px; font-size: 13px; font-weight: 600; margin-bottom: 14px;
    }
    .notice a { color: #1b1200; }
    .line { display: flex; align-items: center; gap: 8px; }
    .coords { display: block; color: var(--text-faint); font-size: 11px; margin-top: 2px; unicode-bidi: isolate; }
    .contact { display: block; color: var(--text-dim); font-size: 12px; margin-top: 2px; unicode-bidi: isolate; }
    .kv dd.route { text-align: start; line-height: 1.45; }
    .kv dd.route .coords { margin-top: 4px; }
    .unknown { color: var(--warn); font-style: italic; }
    .link-btn { background: none; border: none; color: var(--brand-strong); font-size: 12px; font-weight: 600; padding: 0; margin-inline-start: 8px; }
  `],
})
export class AdminRideDetailComponent implements OnInit {
  private admin = inject(AdminService);
  private places = inject(PlaceService);
  private route = inject(ActivatedRoute);
  private i18n = inject(I18nService);
  private toast = inject(ToastService);

  readonly detail = signal<AdminRideDetail | null>(null);
  readonly payment = signal<AdminPayment | null>(null);
  readonly loading = signal(true);
  readonly pending = signal<ActionKind | null>(null);
  readonly reason = signal('');
  readonly submitting = signal(false);
  readonly openRideId = signal<string | null>(null);
  readonly paymentAudit = signal<AdminMoneyAuditRow[]>([]);
  readonly refunding = signal(false);
  readonly refundReason = signal('');
  readonly pickupLabel = signal('');
  readonly dropoffLabel = signal('');
  readonly pickupKnown = signal(false);
  readonly dropoffKnown = signal(false);
  private readonly people = signal<Record<string, AdminUserRow>>({});

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    const rideId = this.route.snapshot.paramMap.get('id');
    if (!rideId) return;
    this.loading.set(true);
    this.admin.ride(rideId).subscribe({
      next: (detail) => {
        this.detail.set(detail);
        this.loading.set(false);
        this.resolveNames(detail);
        this.resolvePlaces();
      },
      error: (err) => {
        this.loading.set(false);
        this.toast.show({ body: this.i18n.api(err, 'admin.loadFailed'), tone: 'error' });
      },
    });
    this.admin.paymentForRide(rideId).subscribe({
      next: (payment) => {
        this.payment.set(payment);
        if (payment) this.loadPaymentAudit(payment.id);
      },
      error: () => this.payment.set(null),
    });
  }

  loadPaymentAudit(paymentId: string): void {
    this.admin.moneyAuditFor(paymentId).subscribe({
      next: (rows) => this.paymentAudit.set(rows),
      error: () => this.paymentAudit.set([]),
    });
  }

  askRefund(): void {
    this.refundReason.set('');
    this.refunding.set(true);
  }

  closeRefund(): void {
    this.refunding.set(false);
  }

  submitRefund(): void {
    const payment = this.payment();
    if (!payment || !this.refundReason().trim() || this.submitting()) return;
    this.submitting.set(true);
    this.admin.refundPayment(payment.id, this.refundReason().trim()).subscribe({
      next: (updated) => {
        this.submitting.set(false);
        this.refunding.set(false);
        this.payment.set(updated);
        this.toast.show({ body: this.i18n.t('admin.refunded'), tone: 'notice', testId: 'refund-done' });
        this.load();
      },
      error: (err) => {
        this.submitting.set(false);
        this.toast.show({ body: this.i18n.api(err, 'admin.actionFailed'), tone: 'error' });
      },
    });
  }

  ask(kind: ActionKind): void {
    this.reason.set('');
    this.pending.set(kind);
  }

  closeSheet(): void {
    this.pending.set(null);
  }

  submit(): void {
    const kind = this.pending();
    const detail = this.detail();
    if (!kind || !detail || !this.reason().trim()) return;
    const reason = this.reason().trim();
    this.submitting.set(true);
    const request = kind === 'complete'
      ? this.admin.forceComplete(detail.ride.id, reason)
      : kind === 'cancel'
        ? this.admin.forceCancel(detail.ride.id, reason)
        : this.admin.releaseDriver(detail.ride.driverId as string, reason);
    request.subscribe({
      next: (outcome: AdminActionOutcome) => {
        this.submitting.set(false);
        this.pending.set(null);
        this.openRideId.set(outcome.openRideId ?? null);
        this.toast.show({ body: this.i18n.t('admin.actionDone'), tone: 'notice', testId: 'admin-action-done' });
        this.load();
      },
      error: (err) => {
        this.submitting.set(false);
        this.toast.show({ body: this.i18n.api(err, 'admin.actionFailed'), tone: 'error' });
      },
    });
  }

  sheetTitle(kind: ActionKind): string {
    return this.i18n.t(kind === 'complete' ? 'admin.forceComplete' : kind === 'cancel' ? 'admin.forceCancel' : 'admin.releaseDriver');
  }

  vehicleLabel(type: string): string {
    const key = `tier.${type}.label`;
    const label = this.i18n.t(key);
    return label === key ? type : label;
  }

  stepLabel(status: string): string {
    const key = `status.${status}`;
    const label = this.i18n.t(key);
    return label === key ? this.actionLabel(status) : label;
  }

  actionLabel(action: string): string {
    const key = `admin.action.${action}`;
    const label = this.i18n.t(key);
    return label === key ? action.replaceAll('_', ' ') : label;
  }

  name(id: string): string {
    return this.people()[id]?.name ?? this.shortId(id);
  }

  contact(id: string): string {
    return this.people()[id]?.phone ?? '';
  }

  actorLabel(actor: string | null): string {
    if (!actor) return '';
    const key = `admin.actor.${actor}`;
    const label = this.i18n.t(key);
    return label === key ? actor : label;
  }

  shortId(id: string | null): string {
    return id ? id.slice(0, 8) : '';
  }

  money(amount: number | null, currency: string | null): string {
    if (amount === null || amount === undefined) return '—';
    const code = currency === 'EGP' ? this.i18n.t('unit.egp') : (currency ?? '');
    return `${amount.toFixed(2)} ${code}`;
  }

  value(event: Event): string {
    return (event.target as HTMLTextAreaElement).value;
  }

  async resolvePlaces(): Promise<void> {
    const detail = this.detail();
    if (!detail) return;
    const { pickupLat, pickupLng, dropoffLat, dropoffLng } = detail.ride;
    const pickup = await this.places.reverse(pickupLat, pickupLng, this.i18n.lang());
    this.pickupLabel.set(pickup ?? '');
    this.pickupKnown.set(!!pickup);
    const dropoff = await this.places.reverse(dropoffLat, dropoffLng, this.i18n.lang());
    this.dropoffLabel.set(dropoff ?? '');
    this.dropoffKnown.set(!!dropoff);
  }

  coords(lat: number, lng: number): string {
    return `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
  }

  private resolveNames(detail: AdminRideDetail): void {
    const ids = [detail.ride.riderId, detail.ride.driverId].filter((id): id is string => !!id);
    this.admin.usersByIds(ids).subscribe({
      next: (users: AdminUserRow[]) => {
        const next: Record<string, AdminUserRow> = {};
        for (const user of users) next[user.id] = user;
        this.people.set(next);
      },
      error: () => {},
    });
  }
}
