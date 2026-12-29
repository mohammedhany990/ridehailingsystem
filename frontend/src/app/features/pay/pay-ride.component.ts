import { Component, EventEmitter, Input, OnChanges, Output, inject, signal } from '@angular/core';
import { TimeoutError, timeout } from 'rxjs';
import { RideService } from '../../core/ride.service';
import { I18nService } from '../../core/i18n.service';
import { TPipe } from '../../shared/t.pipe';
import { StripeSheetComponent } from './stripe-sheet.component';

const PAY_TIMEOUT_MS = 25000;

type PayState = 'unpaid' | 'failed' | 'in_progress' | 'paid';

@Component({
  selector: 'app-pay-ride',
  standalone: true,
  imports: [TPipe, StripeSheetComponent],
  template: `
    @if (state() === 'paid') {
      <p class="paid" data-testid="pay-paid">{{ 'unpaid.paid' | t }}</p>
    } @else {
      <button type="button" class="cta" [class.inline]="compact" data-testid="pay-ride" [disabled]="paying()" (click)="pay()">
        {{ paying() ? ('common.loading' | t) + '…' : label() }}
      </button>
      @if (!error() && state() === 'failed') {
        <p class="note" data-testid="pay-note-failed">{{ 'unpaid.failedNote' | t }}</p>
      }
      @if (!error() && state() === 'in_progress') {
        <p class="note" data-testid="pay-note-progress">{{ 'unpaid.inProgress' | t }}</p>
      }
      @if (error()) {
        <p class="err" role="alert" data-testid="pay-error">{{ error() }}</p>
      }
    }
    @if (session(); as s) {
      <div class="layer">
        <app-stripe-sheet
          [clientSecret]="s.clientSecret"
          [publishableKey]="s.publishableKey"
          [paymentId]="s.paymentId"
          [amount]="s.amount"
          [currency]="s.currency"
          (succeeded)="onCardPaid()"
          (failed)="onCardFailed($event)"
        />
      </div>
    }
  `,
  styles: `
    :host { display: block; }
    .cta {
      width: 100%; padding: 12px 16px; border: none; border-radius: var(--radius-md);
      background: linear-gradient(135deg, var(--brand), var(--brand-strong, var(--brand)));
      color: #fff; font-size: 14.5px; font-weight: 700; cursor: pointer;
      box-shadow: var(--shadow-md); transition: transform var(--dur-fast) var(--ease-out), filter var(--dur-fast);
    }
    .cta:hover:not(:disabled) { transform: translateY(-1px); filter: brightness(1.06); }
    .cta:disabled { opacity: 0.55; cursor: not-allowed; box-shadow: none; }
    .cta.inline { width: auto; padding: 8px 16px; font-size: 13px; min-height: 36px; box-shadow: none; flex: none; }
    .note { margin: 6px 0 0; font-size: 12px; color: var(--text-dim); text-align: center; }
    .err { margin: 6px 0 0; font-size: 12.5px; color: var(--danger); text-align: center; }
    .paid { margin: 0; font-size: 13px; font-weight: 700; color: var(--accent); text-align: center; }
    .layer { position: fixed; inset: 0; z-index: 600; pointer-events: none; }
    .layer app-stripe-sheet { pointer-events: auto; }
  `,
})
export class PayRideComponent implements OnChanges {
  @Input({ required: true }) paymentId!: string;
  @Input() status = 'PENDING';
  @Input() compact = false;
  @Output() paid = new EventEmitter<void>();

  private rideService = inject(RideService);
  private i18n = inject(I18nService);

  readonly paying = signal(false);
  readonly error = signal('');
  readonly state = signal<PayState>('unpaid');
  readonly session = signal<{
    clientSecret: string;
    publishableKey: string;
    paymentId: string;
    amount: number;
    currency: string;
  } | null>(null);

  ngOnChanges(): void {
    if (this.paying()) return;
    this.state.set(this.fromStatus(this.status));
  }

  label(): string {
    if (this.state() === 'in_progress') return this.i18n.t('unpaid.finish');
    if (this.state() === 'failed') return this.i18n.t('unpaid.retry');
    return this.i18n.t('unpaid.payNow');
  }

  private fromStatus(status: string): PayState {
    if (status === 'SUCCEEDED' || status === 'REFUNDED') return 'paid';
    if (status === 'REQUIRES_CONFIRMATION') return 'in_progress';
    if (status === 'FAILED') return 'failed';
    return 'unpaid';
  }

  pay(): void {
    if (this.paying()) return;
    this.paying.set(true);
    this.error.set('');
    this.rideService
      .charge(this.paymentId)
      .pipe(timeout(PAY_TIMEOUT_MS))
      .subscribe({
        next: (res) => {
          if (res.status === 'SUCCEEDED') {
            this.finish();
            return;
          }
          if (res.gateway === 'stripe' && res.clientSecret) {
            this.rideService
              .paymentConfig()
              .pipe(timeout(PAY_TIMEOUT_MS))
              .subscribe({
                next: (cfg) => {
                  this.paying.set(false);
                  if (cfg.publishableKey) {
                    this.session.set({
                      clientSecret: res.clientSecret!,
                      publishableKey: cfg.publishableKey,
                      paymentId: this.paymentId,
                      amount: res.amount,
                      currency: res.currency,
                    });
                  } else {
                    this.error.set(this.i18n.t('pay.noKey'));
                  }
                },
                error: (e) => this.fail(e),
              });
            return;
          }
          this.confirmSimulated();
        },
        error: (e) => this.fail(e),
      });
  }

  private confirmSimulated(): void {
    this.rideService
      .confirmSimulated(this.paymentId)
      .pipe(timeout(PAY_TIMEOUT_MS))
      .subscribe({
        next: () => this.finish(),
        error: (e) => this.fail(e),
      });
  }

  private finish(): void {
    this.paying.set(false);
    this.session.set(null);
    this.state.set('paid');
    this.paid.emit();
  }

  private fail(err: unknown): void {
    this.paying.set(false);
    this.session.set(null);
    this.state.set('failed');
    this.error.set(err instanceof TimeoutError ? this.i18n.t('pay.timeout') : this.i18n.api(err, 'pay.failed'));
  }

  onCardPaid(): void {
    this.finish();
  }

  onCardFailed(message: string): void {
    this.session.set(null);
    if (message) {
      this.paying.set(false);
      this.state.set('failed');
      this.error.set(message);
      return;
    }
    this.paying.set(false);
    this.state.set('in_progress');
  }
}
