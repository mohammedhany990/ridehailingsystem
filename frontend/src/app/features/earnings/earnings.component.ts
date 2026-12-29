import { Component, OnInit, computed, effect, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import {
  EarningsDay,
  EarningsMonth,
  EarningsService,
  EarningsSummary,
  EarningsTrip,
  EarningsTotals,
} from '../../core/earnings.service';
import { I18nService, Lang } from '../../core/i18n.service';
import { AddressService, cleanLabel, composeAddress, languageOf } from '../../core/address.service';
import { TPipe } from '../../shared/t.pipe';
import { CurPipe } from '../../shared/cur.pipe';
import { EarningsChartComponent } from './earnings-chart.component';

type PeriodKey = 'today' | 'week' | 'month' | 'custom';

const MIN_ONLINE_MINUTES_FOR_HOURLY = 15;

const NO_TOTALS: EarningsTotals = {
  trips: 0,
  grossEarnings: 0,
  serviceFee: 0,
  netEarnings: 0,
  tips: 0,
  bonuses: 0,
  cashCollected: 0,
  cardCollected: 0,
  owedToDriver: 0,
  onlineMinutes: 0,
  cancelledTrips: 0,
  averagePerTrip: null,
  averagePerHour: null,
  currency: '',
};

@Component({
  selector: 'app-earnings',
  standalone: true,
  imports: [DecimalPipe, RouterLink, TPipe, CurPipe, EarningsChartComponent],
  template: `
    <div class="page">
      <header class="head">
        <div class="titles">
          <h1>{{ 'ern.title' | t }}</h1>
          <p class="range" data-testid="earnings-range">{{ rangeCaption() }}</p>
        </div>
        <div class="periods" role="group" [attr.aria-label]="'ern.aria.period' | t">
          @for (p of periods; track p) {
            <button
              type="button"
              class="period"
              [class.on]="period() === p"
              [attr.data-period]="p"
              [attr.aria-pressed]="period() === p"
              (click)="setPeriod(p)"
            >{{ ('ern.period.' + p) | t }}</button>
          }
        </div>
      </header>

      @if (period() === 'custom') {
        <div class="custom" data-testid="custom-range">
          <label>
            <span>{{ 'ern.period.from' | t }}</span>
            <input type="date" [value]="customFrom()" (change)="setCustomFrom($event)" data-testid="range-from" />
          </label>
          <label>
            <span>{{ 'ern.period.to' | t }}</span>
            <input type="date" [value]="customTo()" (change)="setCustomTo($event)" data-testid="range-to" />
          </label>
          @if (rangeError()) {
            <p class="range-error" data-testid="range-invalid">{{ 'ern.period.invalid' | t }}</p>
          }
        </div>
      }

      @if (loading()) {
        <div class="skeleton" data-testid="earnings-loading">
          <p class="dim">{{ 'ern.state.loading' | t }}</p>
          <div class="sk sk-hero"></div>
          <div class="sk sk-chart"></div>
        </div>
      } @else if (failed()) {
        <div class="card notice" data-testid="earnings-error">
          <p>{{ 'ern.state.error' | t }}</p>
          <button type="button" class="cta" (click)="reload()">{{ 'ern.state.retry' | t }}</button>
        </div>
      } @else if (noHistory()) {
        <div class="card empty" data-testid="earnings-empty">
          <span class="empty-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.7">
              <path d="M3 20V10m6 10V5m6 15v-7m6 7V8" stroke-linecap="round" />
            </svg>
          </span>
          <h2>{{ 'ern.state.empty' | t }}</h2>
          <p>{{ 'ern.state.emptyBody' | t }}</p>
          <a class="cta" routerLink="/">{{ 'ern.state.emptyCta' | t }}</a>
        </div>
      } @else {
        <div class="grid">
          <section class="card hero" data-testid="earnings-hero">
            <span class="label">{{ 'ern.totals.earnings' | t }} · {{ 'ern.totals.earningsFor' | t }}</span>
            <strong class="big" data-testid="earnings-net">
              {{ totals().netEarnings | number: '1.2-2' }} <small>{{ currency() | cur }}</small>
            </strong>
            <dl class="breakdown">
              @if (hasBreakdown()) {
                <div>
                  <dt>{{ 'ern.totals.gross' | t }}</dt>
                  <dd data-testid="earnings-gross">{{ totals().grossEarnings | number: '1.2-2' }}</dd>
                </div>
              }
              @if (totals().serviceFee > 0) {
                <div>
                  <dt>{{ 'ern.totals.serviceFee' | t }}</dt>
                  <dd class="neg" data-testid="earnings-fee">−{{ totals().serviceFee | number: '1.2-2' }}</dd>
                </div>
              }
              @if (totals().tips > 0) {
                <div>
                  <dt>{{ 'ern.totals.tips' | t }}</dt>
                  <dd data-testid="earnings-tips">{{ totals().tips | number: '1.2-2' }}</dd>
                </div>
              }
              @if (totals().bonuses > 0) {
                <div>
                  <dt>{{ 'ern.totals.bonuses' | t }}</dt>
                  <dd data-testid="earnings-bonuses">{{ totals().bonuses | number: '1.2-2' }}</dd>
                </div>
              }
            </dl>
          </section>

          <section class="card payout-card" data-testid="earnings-payout">
            <h2>{{ 'ern.payout.title' | t }}</h2>
            @if (totals().owedToDriver > 0) {
              <strong class="owed">{{ totals().owedToDriver | number: '1.2-2' }} <small>{{ currency() | cur }}</small></strong>
              <p class="note">{{ payoutLine() }}</p>
            } @else {
              <strong class="owed">{{ 'ern.payout.none' | t }}</strong>
            }
            <p class="hint">{{ 'ern.payout.note' | t }}</p>
            @if (totals().cashCollected > 0) {
              <div class="cash-row" data-testid="earnings-cash">
                <span class="label">{{ 'ern.totals.cash' | t }}</span>
                <b>{{ totals().cashCollected | number: '1.2-2' }} {{ currency() | cur }}</b>
                <span class="hint">{{ 'ern.totals.cashHint' | t }}</span>
              </div>
            }
          </section>

          <section class="chart-card">
            <app-earnings-chart [data]="chartDays()" [active]="selectedDay()" (pickDay)="selectDay($event)" />
          </section>

          <section class="stats" data-testid="earnings-stats">
            <div class="card stat">
              <span class="label">{{ 'ern.totals.trips' | t }}</span>
              <b data-testid="earnings-trips">{{ tripsLabel(totals().trips) }}</b>
            </div>
            <div class="card stat">
              <span class="label">{{ 'ern.totals.avgPerTrip' | t }}</span>
              <b data-testid="earnings-avg-trip">{{ averagePerTrip() === null ? ('ern.value.none' | t) : money(averagePerTrip()!) }}</b>
            </div>
            <div class="card stat">
              <span class="label">{{ 'ern.totals.avgPerHour' | t }}</span>
              <b data-testid="earnings-avg-hour">{{ averagePerHour() === null ? ('ern.value.none' | t) : money(averagePerHour()!) }}</b>
            </div>
            <div class="card stat">
              <span class="label">{{ 'ern.totals.online' | t }}</span>
              <b data-testid="earnings-online">{{ duration(totals().onlineMinutes) }}</b>
            </div>
            <div class="card stat">
              <span class="label">{{ 'ern.totals.cancelled' | t }}</span>
              <b data-testid="earnings-cancelled">{{ totals().cancelledTrips }}</b>
            </div>
            @if (totals().trips === 1) {
              <p class="single-note" data-testid="earnings-single">{{ 'ern.state.singleTrip' | t }}</p>
            }
          </section>
        </div>

        @if (totals().trips === 0) {
          <div class="card notice zero" data-testid="earnings-zero">
            <p>{{ 'ern.state.zero' | t }}</p>
          </div>
        } @else {
          <div class="lower">
            <section class="months" data-testid="earnings-months">
              <h2>{{ 'ern.months.title' | t }}</h2>
              @for (m of months(); track m.key) {
                <div class="month" [class.open]="isOpen(m.key)" [attr.data-month]="m.key">
                  <button
                    type="button"
                    class="month-head"
                    (click)="toggleMonth(m.key)"
                    [attr.aria-expanded]="isOpen(m.key)"
                    [attr.aria-label]="'ern.aria.monthToggle' | t"
                  >
                    <span class="m-label">{{ monthLabel(m) }}</span>
                    <span class="m-trips">{{ tripsLabel(m.trips) }}</span>
                    <span class="m-money">{{ m.netEarnings | number: '1.2-2' }} {{ currency() | cur }}</span>
                    <span class="chev" aria-hidden="true"></span>
                  </button>
                  @if (isOpen(m.key)) {
                    <div class="days">
                      @for (d of m.days; track d.key) {
                        <button
                          type="button"
                          class="day"
                          [class.on]="selectedDay() === d.key"
                          [attr.data-day]="d.key"
                          [attr.aria-label]="'ern.aria.daySelect' | t"
                          (click)="selectDay(selectedDay() === d.key ? null : d.key)"
                        >
                          <span class="d-label">{{ dayLabel(d) }}</span>
                          <span class="d-trips">{{ tripsLabel(d.trips) }}</span>
                          <span class="d-money">{{ d.netEarnings | number: '1.2-2' }}</span>
                        </button>
                      } @empty {
                        <p class="dim">{{ 'ern.days.empty' | t }}</p>
                      }
                    </div>
                  }
                </div>
              }
            </section>

            <section class="trips" data-testid="earnings-trips-list">
              <div class="trips-head">
                <h2>{{ 'ern.trips.title' | t }}</h2>
                @if (selectedDay()) {
                  <button type="button" class="clear" (click)="selectDay(null)">{{ 'ern.trips.allDays' | t }}</button>
                }
              </div>
              @if (tripsLoading()) {
                <p class="dim">{{ 'ern.trips.loading' | t }}</p>
              } @else if (trips().length === 0) {
                <div data-testid="earnings-trips-empty">
                  <p class="dim">{{ 'ern.trips.empty' | t }}</p>
                  <p class="hint">{{ 'ern.trips.emptyHint' | t }}</p>
                </div>
              } @else {
                <ul class="trip-list" [attr.aria-label]="'ern.aria.tripList' | t">
                  @for (t of trips(); track t.id) {
                    <li class="trip" [attr.data-trip]="t.id">
                      <div class="t-main">
                        <span class="t-time">{{ tripTime(t.startedAt) }}</span>
                        <span class="t-route">
                          <span class="t-from" data-testid="trip-from">{{ routeFrom(t) || ('ern.trip.noRoute' | t) }}</span>
                          <span class="t-arrow" aria-hidden="true">→</span>
                          <span class="t-to" data-testid="trip-to">{{ routeTo(t) || ('ern.trip.noRoute' | t) }}</span>
                        </span>
                      </div>
                      <div class="t-meta">
                        @if (hasDistance(t)) {
                          <span data-testid="trip-distance">{{ t.distanceKm | number: '1.1-1' }} {{ 'ern.unit.km' | t }}</span>
                        }
                        @if (hasDuration(t)) {
                          <span data-testid="trip-duration">{{ t.durationMin }} {{ 'ern.unit.minute' | t }}</span>
                        }
                        <span class="method" [attr.data-method]="method(t)">{{ ('ern.trip.' + method(t)) | t }}</span>
                      </div>
                      <div class="t-money">
                        <b>{{ t.fare | number: '1.2-2' }}</b>
                        <span class="net">{{ 'ern.trip.net' | t }} {{ t.net | number: '1.2-2' }}</span>
                        @if (t.tip > 0) {
                          <span class="tip">+{{ t.tip | number: '1.2-2' }} {{ 'ern.totals.tips' | t }}</span>
                        }
                      </div>
                    </li>
                  }
                </ul>
                @if (trips().length < tripsTotal()) {
                  <button type="button" class="more" (click)="moreTrips()">{{ 'ern.trips.loadMore' | t }}</button>
                }
              }
            </section>
          </div>
        }
      }
    </div>
  `,
  styles: `
    .page {
      padding: calc(env(safe-area-inset-top, 0px) + 76px) 18px 110px;
      max-width: 1120px; margin: 0 auto; animation: fade-up var(--dur-med) var(--ease-out);
    }
    .head { display: flex; flex-direction: column; gap: 12px; margin-bottom: 16px; }
    .titles h1 { font-size: 26px; letter-spacing: -0.03em; margin: 0; }
    .range { margin: 4px 0 0; font-size: 13px; color: var(--text-dim); }
    .periods {
      display: flex; gap: 4px; padding: 4px; border-radius: 999px;
      background: var(--bg-card); border: 1px solid var(--line); overflow-x: auto;
    }
    .period {
      flex: 1; border: 0; background: none; color: var(--text-dim);
      padding: 8px 12px; border-radius: 999px; font-size: 12.5px; font-weight: 650; white-space: nowrap;
      transition: background var(--dur-fast), color var(--dur-fast);
    }
    .period.on { background: var(--brand); color: #fff; }
    .custom { display: flex; flex-wrap: wrap; gap: 10px; align-items: flex-end; margin-bottom: 16px; }
    .custom label { display: flex; flex-direction: column; gap: 5px; font-size: 12px; color: var(--text-dim); }
    .custom input {
      background: var(--bg-card); border: 1px solid var(--field-line); border-radius: var(--radius-sm);
      padding: 9px 11px; font-size: 13px;
    }
    .range-error { margin: 0; font-size: 12px; color: var(--danger); }
    .grid { display: grid; gap: 12px; grid-template-columns: 1fr; }
    .card { background: var(--bg-card); border: 1px solid var(--line); border-radius: var(--radius-lg); padding: 16px 18px; }
    .label { font-size: 12px; color: var(--text-dim); }
    .hero { display: flex; flex-direction: column; gap: 6px; }
    .big { font-size: 34px; letter-spacing: -0.03em; line-height: 1.1; }
    .big small { font-size: 13px; font-weight: 600; color: var(--text-dim); letter-spacing: 0; }
    .breakdown { display: flex; flex-wrap: wrap; gap: 8px 22px; margin: 10px 0 0; }
    .breakdown div { display: flex; flex-direction: column; gap: 2px; }
    .breakdown dt { font-size: 11.5px; color: var(--text-faint); }
    .breakdown dd { margin: 0; font-size: 14px; font-weight: 700; }
    .neg { color: var(--danger); }
    .payout-card { display: flex; flex-direction: column; gap: 4px; }
    .payout-card h2 { margin: 0 0 6px; font-size: 15px; letter-spacing: -0.01em; }
    .owed { font-size: 26px; letter-spacing: -0.02em; }
    .owed small { font-size: 12px; font-weight: 600; color: var(--text-dim); letter-spacing: 0; }
    .payout-card .note { margin: 2px 0 0; font-size: 12px; color: var(--text-dim); }
    .cash-row { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 10px; margin-top: 12px; padding-top: 10px; border-top: 1px dashed var(--line); }
    .cash-row b { font-size: 15px; }
    .cash-row .hint { flex: 1 1 100%; margin: 0; }
    .months h2, .trips h2 { margin: 0 0 12px; font-size: 15px; letter-spacing: -0.01em; }
    .hint { margin: 4px 0 10px; font-size: 11.5px; color: var(--text-faint); line-height: 1.5; }
    .stats { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
    .stat { display: flex; flex-direction: column; gap: 5px; padding: 13px 14px; border-radius: var(--radius-md); }
    .stat b { font-size: 17px; letter-spacing: -0.01em; }
    .single-note { grid-column: 1 / -1; margin: 2px 0 0; font-size: 11.5px; color: var(--text-faint); line-height: 1.5; }
    .lower { display: grid; gap: 12px; margin-top: 12px; }
    .months { background: var(--bg-card); border: 1px solid var(--line); border-radius: var(--radius-lg); padding: 16px 14px; }
    .month + .month { border-top: 1px solid var(--line); }
    .month-head {
      width: 100%; display: flex; align-items: center; gap: 10px;
      background: none; border: 0; color: inherit; padding: 11px 4px; text-align: start;
    }
    .m-label { font-weight: 700; font-size: 13.5px; flex: 1; }
    .m-trips { font-size: 12px; color: var(--text-dim); }
    .m-money { font-weight: 700; font-size: 13.5px; }
    .chev { width: 8px; height: 8px; border-inline-end: 2px solid var(--text-faint); border-bottom: 2px solid var(--text-faint); transform: rotate(45deg); transition: transform var(--dur-fast); flex: none; }
    [dir='rtl'] .chev { transform: rotate(45deg) scaleX(-1); }
    .month.open .chev { transform: rotate(225deg); }
    [dir='rtl'] .month.open .chev { transform: rotate(225deg) scaleX(-1); }
    .days { padding: 0 0 8px; }
    .day {
      width: 100%; display: flex; align-items: center; gap: 10px;
      background: none; border: 0; color: inherit; padding: 9px 4px 9px 14px; border-radius: var(--radius-sm);
      font-size: 12.5px; text-align: start;
    }
    [dir='rtl'] .day { padding: 9px 14px 9px 4px; }
    .day:hover { background: var(--bg-elev); }
    .day.on { background: var(--brand-soft); }
    .d-label { flex: 1; color: var(--text-dim); }
    .day.on .d-label { color: var(--text); font-weight: 650; }
    .d-trips { color: var(--text-faint); font-size: 11.5px; }
    .d-money { font-weight: 650; min-width: 62px; text-align: end; }
    .trips { background: var(--bg-card); border: 1px solid var(--line); border-radius: var(--radius-lg); padding: 16px 14px; }
    .trips-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
    .clear, .more {
      background: var(--bg-elev); border: 1px solid var(--line); color: var(--text-dim);
      border-radius: 999px; padding: 6px 12px; font-size: 12px; font-weight: 600;
    }
    .more { display: block; width: 100%; margin-top: 10px; padding: 10px; }
    .dim { color: var(--text-dim); font-size: 13px; margin: 0; }
    .trip-list { list-style: none; margin: 0; padding: 0; }
    .trip { display: grid; gap: 6px; padding: 12px 4px; border-top: 1px solid var(--line); }
    .trip:first-child { border-top: 0; }
    .t-main { display: flex; align-items: baseline; gap: 10px; }
    .t-time { font-size: 12px; color: var(--text-faint); font-variant-numeric: tabular-nums; }
    .t-route { font-size: 13.5px; font-weight: 650; display: flex; flex-wrap: wrap; gap: 6px; }
    .t-arrow { color: var(--text-faint); }
    [dir='rtl'] .t-arrow { transform: scaleX(-1); }
    .t-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; font-size: 11.5px; color: var(--text-dim); }
    .method {
      padding: 2px 9px; border-radius: 999px; font-weight: 700; font-size: 10.5px;
      background: var(--brand-soft); color: var(--brand-strong);
    }
    .method[data-method='cash'] { background: var(--accent-soft); color: var(--accent); }
    .method[data-method='other'] { background: var(--bg-elev); color: var(--text-dim); }
    .t-money { display: flex; align-items: baseline; gap: 10px; font-size: 12px; color: var(--text-faint); }
    .t-money b { font-size: 15px; color: var(--text); }
    .tip { color: var(--accent); font-weight: 650; }
    .empty { display: flex; flex-direction: column; align-items: center; gap: 8px; text-align: center; padding: 46px 22px; }
    .empty-icon { width: 56px; height: 56px; border-radius: 50%; display: grid; place-items: center; background: var(--brand-soft); color: var(--brand-strong); }
    .empty h2 { margin: 6px 0 0; font-size: 18px; }
    .empty p { margin: 0; max-width: 42ch; color: var(--text-dim); font-size: 13.5px; line-height: 1.6; }
    .cta {
      margin-top: 10px; display: inline-block; background: var(--brand); color: #fff; text-decoration: none;
      border: 0; border-radius: 999px; padding: 11px 22px; font-weight: 700; font-size: 13.5px;
    }
    .notice { display: flex; flex-direction: column; align-items: center; gap: 10px; text-align: center; padding: 34px 20px; }
    .notice p { margin: 0; color: var(--text-dim); }
    .zero { margin-top: 12px; }
    .skeleton .sk { background: var(--bg-card); border: 1px solid var(--line); border-radius: var(--radius-lg); animation: pulse-dot 1.6s infinite; }
    .sk-hero { height: 176px; }
    .sk-chart { height: 240px; }
    @media (min-width: 900px) {
      .head { flex-direction: row; align-items: flex-end; justify-content: space-between; }
      .periods { flex: none; }
      .grid { grid-template-columns: minmax(0, 1.45fr) minmax(0, 1fr); align-items: start; }
      .lower { grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr); align-items: start; }
      .big { font-size: 40px; }
    }
  `,
})
export class EarningsComponent implements OnInit {
  private earningsService = inject(EarningsService);
  private i18n = inject(I18nService);
  private address = inject(AddressService);

  private readonly routeLabels = signal<Record<string, { from: string | null; to: string | null }>>({});

  constructor() {
    effect(() => {
      const lang = this.i18n.lang();
      const trips = this.trips();
      if (!trips.length) {
        this.routeLabels.set({});
        return;
      }
      void this.resolveRouteLabels(trips, lang);
    });
  }

  readonly periods: PeriodKey[] = ['today', 'week', 'month', 'custom'];

  readonly period = signal<PeriodKey>('week');
  readonly customFrom = signal('');
  readonly customTo = signal('');
  readonly loading = signal(true);
  readonly failed = signal(false);
  readonly summary = signal<EarningsSummary | null>(null);
  readonly zone = signal<string | null>(null);
  readonly asOf = signal<string | null>(null);
  readonly selectedDay = signal<string | null>(null);
  readonly openMonths = signal<string[]>([]);
  readonly trips = signal<EarningsTrip[]>([]);
  readonly tripsTotal = signal(0);
  readonly tripsLoading = signal(false);
  private tripsPage = 0;

  readonly totals = computed<EarningsTotals>(() => this.summary()?.totals ?? NO_TOTALS);
  readonly months = computed<EarningsMonth[]>(() => this.summary()?.months ?? []);
  readonly currency = computed(() => this.summary()?.currency ?? this.totals().currency ?? '');
  readonly hasBreakdown = computed(() => {
    const totals = this.totals();
    const gross = Number(totals.grossEarnings);
    const net = Number(totals.netEarnings);
    return Math.abs(gross - net) >= 0.01 || Number(totals.serviceFee) > 0 || Number(totals.tips) > 0 || Number(totals.bonuses) > 0;
  });

  readonly noHistory = computed(() => this.months().length === 0 && this.totals().trips === 0);
  readonly rangeError = computed(() => this.period() === 'custom' && this.customFrom() > this.customTo());

  readonly rangeCaption = computed(() => {
    const range = this.range();
    if (!range) return '';
    const { from, to } = range;
    const locale = this.i18n.lang() === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB';
    const fmt = (key: string, options: Intl.DateTimeFormatOptions) => {
      const date = this.parseKey(key);
      return date ? new Intl.DateTimeFormat(locale, options).format(date) : key;
    };
    if (from === to) return fmt(from, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const sameYear = from.slice(0, 4) === to.slice(0, 4);
    const left = fmt(from, { day: 'numeric', month: 'short', year: sameYear ? undefined : 'numeric' });
    const right = fmt(to, { day: 'numeric', month: 'short', year: 'numeric' });
    return `${left} – ${right}`;
  });

  readonly chartDays = computed<EarningsDay[]>(() => {
    const range = this.range();
    if (!range) return [];
    const { from, to } = range;
    const byKey = new Map<string, EarningsDay>();
    for (const month of this.months()) {
      for (const day of month.days) byKey.set(day.key, day);
    }
    const keys = this.daysBetween(from, to);
    if (keys.length <= 31) {
      return keys.map((key) => byKey.get(key) ?? { key, trips: 0, grossEarnings: 0, netEarnings: 0 });
    }
    return keys.map((key) => byKey.get(key)).filter((day): day is EarningsDay => !!day);
  });

  readonly averagePerTrip = computed<number | null>(() => {
    const totals = this.totals();
    return totals.trips > 0 ? Number(totals.netEarnings) / totals.trips : null;
  });

  readonly averagePerHour = computed<number | null>(() => {
    const totals = this.totals();
    const minutes = Number(totals.onlineMinutes) || 0;
    // Under the floor there is no honest hourly figure: a few minutes online times any fare
    // divides into a number that says nothing about a rate. The copy's dash says that.
    if (minutes < MIN_ONLINE_MINUTES_FOR_HOURLY) return null;
    const given = totals.averagePerHour;
    if (typeof given === 'number') return given;
    return Number(totals.netEarnings) / (minutes / 60);
  });

  ngOnInit(): void {
    const initial = this.range();
    this.openMonths.set(initial ? [this.monthKeyOf(initial.to)] : []);
    this.load();
  }

  setPeriod(period: PeriodKey): void {
    if (this.period() === period) return;
    this.period.set(period);
    this.selectedDay.set(null);
    if (period !== 'custom' || !this.rangeError()) {
      const initial = this.range();
    this.openMonths.set(initial ? [this.monthKeyOf(initial.to)] : []);
      this.load();
    }
  }

  setCustomFrom(event: Event): void {
    this.customFrom.set((event.target as HTMLInputElement).value);
    if (!this.rangeError()) {
      this.selectedDay.set(null);
      this.load();
    }
  }

  setCustomTo(event: Event): void {
    this.customTo.set((event.target as HTMLInputElement).value);
    if (!this.rangeError()) {
      this.selectedDay.set(null);
      this.load();
    }
  }

  reload(): void {
    this.load();
  }

  selectDay(key: string | null): void {
    this.selectedDay.set(key);
    if (key) this.openMonths.set([this.monthKeyOf(key)]);
    this.loadTrips();
  }

  toggleMonth(key: string): void {
    const open = this.openMonths();
    this.openMonths.set(open.includes(key) ? open.filter((k) => k !== key) : [...open, key]);
  }

  isOpen(key: string): boolean {
    return this.openMonths().includes(key);
  }

  moreTrips(): void {
    this.tripsPage += 1;
    this.loadTrips(true);
  }

  monthLabel(month: EarningsMonth): string {
    const date = this.parseKey(`${month.key}-01`);
    if (!date) return month.label ?? month.key;
    const locale = this.i18n.lang() === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB';
    return new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(date);
  }

  dayLabel(day: EarningsDay): string {
    const date = this.parseKey(day.key);
    if (!date) return day.label ?? day.key;
    const locale = this.i18n.lang() === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB';
    return new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short' }).format(date);
  }

  tripTime(value: string): string {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    const locale = this.i18n.lang() === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB';
    return new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(date);
  }

  routeFrom(trip: EarningsTrip): string | null {
    return this.routeLabels()[trip.id]?.from ?? null;
  }

  routeTo(trip: EarningsTrip): string | null {
    return this.routeLabels()[trip.id]?.to ?? null;
  }

  private async resolveRouteLabels(trips: EarningsTrip[], lang: Lang): Promise<void> {
    const page = trips.slice(0, 12);
    const resolved = await Promise.all(
      page.map(async (trip) => {
        const [from, to] = await Promise.all([
          this.routeLabel(trip.fromLabel, trip.pickupLat, trip.pickupLng, lang),
          this.routeLabel(trip.toLabel, trip.dropoffLat, trip.dropoffLng, lang),
        ]);
        return { id: trip.id, from, to };
      }),
    );
    const next: Record<string, { from: string | null; to: string | null }> = {};
    for (const entry of resolved) next[entry.id] = { from: entry.from, to: entry.to };
    this.routeLabels.set(next);
  }

  private async routeLabel(
    stored: string | null | undefined,
    lat: number | null | undefined,
    lng: number | null | undefined,
    lang: Lang,
  ): Promise<string | null> {
    const text = (stored ?? '').trim();
    // A label with no letters is not an address. A stored value of "11513" used to pass the
    // "already in this language" test because digits carry no script, and that is how the Arabic
    // pickup rendered as a postcode. Such a value is no label at all: the geocode carries the row.
    const labelled = /[A-Za-z\u0600-\u06FF]/.test(text);
    if (text && labelled && (languageOf(text) === lang || languageOf(text) === null)) return this.withoutRepeats(text, lang);
    const geocoded =
      lat !== null && lat !== undefined && lng !== null && lng !== undefined
        ? ((await this.address.label(lat, lng, lang).catch(() => null))?.text ?? '').trim()
        : '';
    // A stored address is finer than a reverse geocode usually is, and replacing it with one can
    // collapse two different ends of a trip onto the same label. Keep the place the rider picked and
    // let the geocoder contribute only the parts it answered in this language, the same way the ride
    // sheet does, so the destination never reads identical to the origin.
    if (text) {
      // The heading is a stored part only when it is already in this language. A stored place name in
      // the other script would put an English run inside an Arabic row (or the reverse), so in that
      // case the geocode carries the row and the stored parts are used only where they match.
      const parts = text.split(/[,،]/).map((part) => part.trim()).filter(Boolean);
      const heading = parts.find((part) => languageOf(part) === lang) ?? '';
      const composed = geocoded ? composeAddress(heading, text, geocoded, lang) : '';
      // cleanLabel keeps parts that carry no script at all, which for an address that leads with a
      // postcode is the postcode: that is how an Arabic row lost its pickup and read "11513". Only a
      // label with a letter in this language is worth showing in place of the geocode.
      const cleaned = cleanLabel(text, lang) ?? '';
      const readable = (lang === 'ar' ? /[\u0600-\u06FF]/ : /[A-Za-z]/).test(cleaned) ? cleaned : '';
      return composed || readable || geocoded || text;
    }
    return geocoded || null;
  }

  /** A geocoder can answer the same part twice; a row that reads القاهرة, القاهرة looks like a bug. */
  private withoutRepeats(text: string, lang: Lang): string {
    const seen = new Set<string>();
    const parts = text
      .split(/[,،]/)
      .map((part) => part.trim())
      .filter(Boolean)
      .filter((part) => {
        const key = part.toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    return parts.join(lang === 'ar' ? '، ' : ', ');
  }

  hasDistance(trip: EarningsTrip): boolean {
    return trip.distanceKm !== null && trip.distanceKm !== undefined && Number(trip.distanceKm) > 0;
  }

  hasDuration(trip: EarningsTrip): boolean {
    return trip.durationMin !== null && trip.durationMin !== undefined && Number(trip.durationMin) > 0;
  }

  method(trip: EarningsTrip): 'card' | 'cash' | 'other' {
    const value = (trip.paymentMethod ?? '').toLowerCase();
    if (value.includes('cash')) return 'cash';
    if (value.includes('card') || value.includes('stripe') || value.includes('online')) return 'card';
    return 'other';
  }

  tripsLabel(count: number): string {
    return this.i18n.tc('ern.count.trip', count);
  }

  money(value: number): string {
    const rounded = Number.isFinite(value) ? value : 0;
    return `${new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(rounded)} ${this.i18n.t('unit.egp')}`;
  }

  duration(minutes: number): string {
    const total = Math.max(0, Math.round(Number(minutes) || 0));
    const hours = Math.floor(total / 60);
    const rest = total % 60;
    if (hours <= 0) return `${rest} ${this.i18n.t('ern.unit.minute')}`;
    return `${hours} ${this.i18n.t('ern.unit.hour')} ${rest} ${this.i18n.t('ern.unit.minute')}`;
  }

  payoutLine(): string {
    const date = this.summary()?.nextPayoutAt;
    if (!date) return this.i18n.t('ern.payout.note');
    const parsed = new Date(date);
    if (Number.isNaN(parsed.getTime())) return this.i18n.t('ern.payout.note');
    const locale = this.i18n.lang() === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB';
    const label = new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'short' }).format(parsed);
    return `${this.i18n.t('ern.payout.date')} · ${label}`;
  }

  private load(): void {
    const range = this.range();
    if (range && range.from > range.to) return;
    this.loading.set(true);
    this.failed.set(false);
    this.earningsService.summary(range?.from, range?.to).subscribe({
      next: (summary) => {
        if (!summary?.timeZone || !summary?.asOf) {
          this.failed.set(true);
          this.loading.set(false);
          return;
        }
        this.zone.set(summary.timeZone);
        this.asOf.set(summary.asOf);
        if (!this.customFrom() || !this.customTo()) {
          const today = this.today();
          this.customFrom.set(this.iso(this.shiftDays(today, -6)));
          this.customTo.set(this.iso(today));
        }
        this.summary.set(summary);
        this.loading.set(false);
        if (!range) {
          this.load();
          return;
        }
        if (this.openMonths().length === 0) this.openMonths.set([this.monthKeyOf(range.to)]);
        this.loadTrips();
      },
      error: () => {
        this.failed.set(true);
        this.loading.set(false);
      },
    });
  }

  private loadTrips(append = false): void {
    const day = this.selectedDay();
    const range = this.range();
    if (!day && !range) return;
    const from = day ?? range!.from;
    const to = day ?? range!.to;
    if (!append) {
      this.tripsPage = 0;
      this.tripsLoading.set(true);
    }
    this.earningsService.trips(from, to, this.tripsPage).subscribe({
      next: (page) => {
        const items = page?.items ?? [];
        this.trips.set(append ? [...this.trips(), ...items] : items);
        this.tripsTotal.set(page?.total ?? items.length);
        this.tripsLoading.set(false);
      },
      error: () => {
        this.tripsLoading.set(false);
        if (!append) {
          this.trips.set([]);
          this.tripsTotal.set(0);
        }
      },
    });
  }

  private range(): { from: string; to: string } | null {
    const today = this.today();
    if (Number.isNaN(today.getTime())) return null;
    switch (this.period()) {
      case 'today':
        return { from: this.iso(today), to: this.iso(today) };
      case 'week': {
        const monday = this.shiftDays(today, -((today.getDay() + 6) % 7));
        return { from: this.iso(monday), to: this.iso(today) };
      }
      case 'month':
        return { from: this.iso(new Date(today.getFullYear(), today.getMonth(), 1)), to: this.iso(today) };
      default:
        return { from: this.customFrom(), to: this.customTo() };
    }
  }

  private daysBetween(from: string, to: string): string[] {
    const start = this.parseKey(from);
    const end = this.parseKey(to);
    if (!start || !end) return [];
    const out: string[] = [];
    const cursor = new Date(start.getTime());
    while (cursor <= end && out.length < 400) {
      out.push(this.iso(cursor));
      cursor.setDate(cursor.getDate() + 1);
    }
    return out;
  }

  private monthKeyOf(key: string): string {
    return (key ?? '').slice(0, 7);
  }

  private today(): Date {
    const zone = this.zone?.() ?? null;
    const asOf = this.asOf?.() ?? null;
    if (!zone || !asOf) return new Date(Number.NaN);
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: zone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date(asOf));
    const pick = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);
    return new Date(pick('year'), pick('month') - 1, pick('day'));
  }

  private shiftDays(date: Date, days: number): Date {
    const copy = new Date(date.getTime());
    copy.setDate(copy.getDate() + days);
    return copy;
  }

  private iso(date: Date): string {
    const pad = (value: number) => String(value).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }

  private parseKey(key: string): Date | null {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(key ?? '');
    if (!match) return null;
    const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    return Number.isNaN(date.getTime()) ? null : date;
  }
}
