import { Component, OnInit, inject, signal } from '@angular/core';
import { AdminMoneyAuditRow, AdminPayoutRow, AdminService, MoneySettings } from '../../core/admin.service';
import { I18nService } from '../../core/i18n.service';
import { ToastService } from '../../core/toast.service';
import { TPipe } from '../../shared/t.pipe';
import { LDatePipe } from '../../shared/ldate.pipe';
import { ADMIN_STYLES } from './admin.styles';

@Component({
  selector: 'app-admin-money',
  standalone: true,
  imports: [TPipe, LDatePipe],
  template: `
    <section class="panel" data-testid="money-commission">
      <h2>{{ 'admin.commission' | t }}</h2>
      <p class="sub">{{ 'admin.commissionHint' | t }}</p>
      <div class="toolbar" style="margin-top: 12px;">
        <label class="field" style="flex: 0 0 140px;">
          <span>{{ 'admin.commissionPercent' | t }}</span>
          <input type="number" min="0" max="90" step="0.5" [value]="percent()" (input)="percent.set(value($event))" data-testid="money-commission-input">
        </label>
        <label class="field" style="flex: 1 1 240px;">
          <span>{{ 'admin.reason' | t }}</span>
          <input type="text" [value]="commissionReason()" (input)="commissionReason.set(value($event))" [placeholder]="'admin.reasonHint' | t" data-testid="money-commission-reason">
        </label>
        <button type="button" class="btn primary" [disabled]="!canSaveCommission()" (click)="saveCommission()" data-testid="money-commission-save">{{ 'admin.saveCommission' | t }}</button>
      </div>
      <p class="sub" style="margin-top: 10px;" data-testid="money-commission-current">{{ 'admin.commissionCurrent' | t }}: <strong dir="ltr">{{ settings()?.commissionPercent }}%</strong></p>
    </section>

    <section class="panel">
      <h2>{{ 'admin.payouts' | t }}</h2>
      <p class="sub">{{ 'admin.payoutsHint' | t }}</p>
      <div class="toolbar" style="margin-top: 12px;">
        <label class="field">
          <span>{{ 'admin.from' | t }}</span>
          <input type="date" [value]="from()" (change)="from.set(value($event))" data-testid="money-from">
        </label>
        <label class="field">
          <span>{{ 'admin.to' | t }}</span>
          <input type="date" [value]="to()" (change)="to.set(value($event))" data-testid="money-to">
        </label>
        <button type="button" class="btn" (click)="loadPayouts()" data-testid="money-period-apply">{{ 'admin.apply' | t }}</button>
      </div>
      <p class="sub" style="margin-top: 8px;" data-testid="money-period">{{ 'admin.period' | t }}: {{ from() | ldate: 'dayMonth': true }} — {{ to() | ldate: 'dayMonth': true }}</p>

      @if (loadingPayouts()) {
        <p class="empty">{{ 'common.loading' | t }}…</p>
      } @else if (rows().length === 0) {
        <p class="empty" data-testid="money-payouts-empty">{{ 'admin.payoutEmpty' | t }}</p>
      } @else {
        <div class="payouts" data-testid="money-payouts">
          <div class="payout head">
            <span class="who">{{ 'admin.payoutDriver' | t }}</span>
            <span class="nums">
              <span>{{ 'admin.payoutRides' | t }}</span>
              <span>{{ 'admin.payoutGross' | t }}</span>
              <span>{{ 'admin.payoutCommission' | t }}</span>
            </span>
            <span class="net">{{ 'admin.payoutNet' | t }}</span>
            <span class="state">{{ 'admin.payoutState' | t }}</span>
          </div>
          @for (row of rows(); track row.driverId) {
            <div class="payout" [attr.data-testid]="'payout-' + row.driverId">
              <span class="who">
                <strong>{{ nameOf(row.driverId) }}</strong>
                <span class="contact" dir="ltr">{{ contactOf(row.driverId) }}</span>
              </span>
              <span class="nums">
                <span><span class="lbl">{{ 'admin.payoutRides' | t }}</span> {{ row.rideCount }}</span>
                <span><span class="lbl">{{ 'admin.payoutGross' | t }}</span> {{ money(row.grossAmount, row.currency) }}</span>
                <span><span class="lbl">{{ 'admin.payoutCommission' | t }}</span> −{{ money(row.commissionAmount, row.currency) }}</span>
              </span>
              <span class="net">{{ money(row.netAmount, row.currency) }}</span>
              <span class="state">
                @if (row.paid) {
                  <span class="pill PAID" [attr.data-testid]="'payout-paid-' + row.driverId">{{ 'admin.paid' | t }}</span>
                  <span class="meta">{{ 'admin.markedBy' | t }} {{ row.markedByEmail }} · {{ row.markedAt | ldate: 'dateTime': true }}</span>
                } @else {
                  <button type="button" class="btn" (click)="ask(row)" [attr.data-testid]="'payout-mark-' + row.driverId">{{ 'admin.markPaid' | t }}</button>
                }
              </span>
            </div>
          }
        </div>
      }
    </section>

    <section class="panel">
      <h2>{{ 'admin.moneyActivity' | t }}</h2>
      @if (activity().length === 0) {
        <p class="sub" data-testid="money-activity-empty">{{ 'admin.moneyActivityEmpty' | t }}</p>
      } @else {
        <div data-testid="money-activity">
          @for (entry of activity(); track entry.id) {
            <div class="audit-item">
              <div class="top">
                <strong>{{ actionLabel(entry.action) }}</strong>
                <span class="meta">{{ entry.createdAt | ldate: 'dateTime': true }}</span>
              </div>
              <div class="reason">{{ entry.reason }}</div>
              <div class="meta">{{ entry.actorEmail }}</div>
            </div>
          }
        </div>
      }
    </section>

    @if (pending(); as row) {
      <div class="sheet-backdrop" (click)="closeSheet()">
        <div class="sheet" (click)="$event.stopPropagation()" role="dialog" aria-modal="true" data-testid="payout-sheet">
          <h3>{{ 'admin.markPaid' | t }}</h3>
          <p class="hint">{{ nameOf(row.driverId) }} · {{ money(row.netAmount, row.currency) }}</p>
          <p class="hint">{{ 'admin.markPaidHint' | t }}</p>
          <label class="field">
            <span>{{ 'admin.reason' | t }}</span>
            <textarea [value]="payoutReason()" (input)="payoutReason.set(value($event))" data-testid="payout-reason"></textarea>
          </label>
          <div class="actions">
            <button type="button" class="btn" (click)="closeSheet()" data-testid="payout-dismiss">{{ 'common.cancel' | t }}</button>
            <button type="button" class="btn primary" [disabled]="!payoutReason().trim() || submitting()" (click)="submitPaid()" data-testid="payout-confirm">{{ 'admin.confirm' | t }}</button>
          </div>
        </div>
      </div>
    }
  `,
  styles: [ADMIN_STYLES + `
    .payouts { margin-top: 12px; }
    .payout { display: grid; grid-template-columns: minmax(0, 1.6fr) 56px minmax(92px, auto) minmax(104px, auto) minmax(104px, auto) minmax(128px, auto); gap: 10px; align-items: center; padding: 10px 2px; border-bottom: 1px solid var(--line); font-size: 13px; }
    .payout:last-child { border-bottom: none; }
    .payout.head { font-size: 11.5px; color: var(--text-dim); font-weight: 600; letter-spacing: 0.02em; }
    .payout .nums { display: contents; }
    .payout .nums > span { text-align: end; unicode-bidi: isolate; }
    .payout .nums > span:first-child { text-align: center; }
    .payout .lbl { display: none; }
    .payout .who { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
    .payout .who strong { font-size: 13.5px; }
    .payout .contact { font-size: 11.5px; color: var(--text-dim); }
    .payout .net { font-weight: 700; text-align: end; unicode-bidi: isolate; }
    .payout .state { display: flex; flex-direction: column; gap: 3px; align-items: flex-end; }
    .payout .meta { font-size: 11px; color: var(--text-dim); text-align: end; }
    .pill.PAID { color: var(--accent); border-color: var(--accent); background: var(--accent-soft); }
    @media (max-width: 720px) {
      .payout { grid-template-columns: 1fr auto; grid-template-areas: 'who net' 'nums nums' 'state state'; row-gap: 6px; }
      .payout.head { display: none; }
      .payout .who { grid-area: who; }
      .payout .net { grid-area: net; }
      .payout .nums { grid-area: nums; display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: 12px; color: var(--text-dim); }
      .payout .nums > span { text-align: start; }
      .payout .lbl { display: inline; font-size: 11px; }
      .payout .state { grid-area: state; align-items: flex-start; }
    }
  `],
})
export class AdminMoneyComponent implements OnInit {
  private admin = inject(AdminService);
  private i18n = inject(I18nService);
  private toast = inject(ToastService);

  readonly settings = signal<MoneySettings | null>(null);
  readonly percent = signal<number | string>('');
  readonly commissionReason = signal('');
  readonly rows = signal<AdminPayoutRow[]>([]);
  readonly activity = signal<AdminMoneyAuditRow[]>([]);
  readonly loadingPayouts = signal(true);
  readonly submitting = signal(false);
  readonly pending = signal<AdminPayoutRow | null>(null);
  readonly payoutReason = signal('');
  readonly from = signal(dayOffset(-29));
  readonly to = signal(dayOffset(0));

  private names = signal<Record<string, { name: string; contact: string }>>({});

  ngOnInit(): void {
    this.loadSettings();
    this.loadPayouts();
    this.loadActivity();
  }

  loadSettings(): void {
    this.admin.moneySettings().subscribe({
      next: (result) => {
        this.settings.set(result);
        this.percent.set(result.commissionPercent);
      },
      error: (err) => this.toast.show({ body: this.i18n.api(err, 'admin.loadFailed'), tone: 'error' }),
    });
  }

  canSaveCommission(): boolean {
    const value = Number(this.percent());
    const current = this.settings()?.commissionPercent;
    return this.commissionReason().trim().length > 0 && !Number.isNaN(value) && value >= 0 && value <= 90 && value !== current;
  }

  saveCommission(): void {
    if (!this.canSaveCommission()) return;
    const reason = this.commissionReason().trim();
    this.submitting.set(true);
    this.admin.setCommission(Number(this.percent()), reason).subscribe({
      next: (result) => {
        this.submitting.set(false);
        this.settings.set(result);
        this.percent.set(result.commissionPercent);
        this.commissionReason.set('');
        this.toast.show({ body: this.i18n.t('admin.commissionSaved'), tone: 'notice' });
        this.loadPayouts();
        this.loadActivity();
      },
      error: (err) => {
        this.submitting.set(false);
        this.toast.show({ body: this.i18n.api(err, 'admin.actionFailed'), tone: 'error' });
      },
    });
  }

  loadPayouts(): void {
    this.loadingPayouts.set(true);
    this.admin.payouts(startOfDay(this.from()), endOfPeriod(this.to())).subscribe({
      next: (result) => {
        this.rows.set(result);
        this.loadingPayouts.set(false);
        this.resolveNames(result.map((row) => row.driverId));
      },
      error: (err) => {
        this.loadingPayouts.set(false);
        this.toast.show({ body: this.i18n.api(err, 'admin.loadFailed'), tone: 'error' });
      },
    });
  }

  loadActivity(): void {
    this.admin.moneyAudit(20).subscribe({
      next: (result) => this.activity.set(result),
      error: () => this.activity.set([]),
    });
  }

  ask(row: AdminPayoutRow): void {
    this.pending.set(row);
    this.payoutReason.set('');
  }

  closeSheet(): void {
    this.pending.set(null);
  }

  submitPaid(): void {
    const row = this.pending();
    if (!row || !this.payoutReason().trim() || this.submitting()) return;
    this.submitting.set(true);
    this.admin.markPaid(row.driverId, startOfDay(this.from()), endOfPeriod(this.to()), this.payoutReason().trim()).subscribe({
      next: (updated) => {
        this.submitting.set(false);
        this.rows.update((list) => list.map((item) => (item.driverId === updated.driverId ? updated : item)));
        this.closeSheet();
        this.toast.show({ body: this.i18n.t('admin.payoutSaved'), tone: 'notice' });
        this.loadActivity();
      },
      error: (err) => {
        this.submitting.set(false);
        this.toast.show({ body: this.i18n.api(err, 'admin.actionFailed'), tone: 'error' });
      },
    });
  }

  nameOf(driverId: string): string {
    return this.names()[driverId]?.name || this.i18n.t('admin.unknownDriver');
  }

  contactOf(driverId: string): string {
    return this.names()[driverId]?.contact || '';
  }

  money(amount: number | null, currency: string | null): string {
    if (amount === null || amount === undefined) return '—';
    const code = currency === 'EGP' ? this.i18n.t('unit.egp') : (currency ?? '');
    return `${amount.toFixed(2)} ${code}`;
  }

  actionLabel(action: string): string {
    const key = `admin.action.${action}`;
    const label = this.i18n.t(key);
    return label === key ? action.replaceAll('_', ' ') : label;
  }

  value(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  private resolveNames(ids: string[]): void {
    const missing = ids.filter((id) => !this.names()[id]);
    if (missing.length === 0) return;
    this.admin.usersByIds(missing).subscribe({
      next: (people) => {
        const next = { ...this.names() };
        for (const person of people) next[person.id] = { name: person.name, contact: person.phone || person.email };
        this.names.set(next);
      },
      error: () => undefined,
    });
  }
}

function dayOffset(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return localDate(date);
}

function localDate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function startOfDay(day: string): string {
  return new Date(`${day}T00:00:00`).toISOString();
}

function endOfPeriod(day: string): string {
  const date = new Date(`${day}T00:00:00`);
  date.setDate(date.getDate() + 1);
  return date.toISOString();
}
