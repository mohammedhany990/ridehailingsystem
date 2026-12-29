import { Component, EventEmitter, Input, Output, computed, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { I18nService } from '../../core/i18n.service';
import { EarningsDay } from '../../core/earnings.service';
import { TPipe } from '../../shared/t.pipe';

@Component({
  selector: 'app-earnings-chart',
  standalone: true,
  imports: [DecimalPipe, TPipe],
  template: `
    <div class="chart-head">
      <div>
        <h2>{{ 'ern.chart.title' | t }}</h2>
        <p class="hint">{{ 'ern.chart.caption' | t }}</p>
      </div>
      @if (selected()) {
        <button type="button" class="clear" (click)="clear()">{{ 'ern.trips.allDays' | t }}</button>
      }
    </div>
    <div class="plot" role="img" [attr.aria-label]="'ern.chart.aria' | t">
      <div class="axis" aria-hidden="true">
        @for (tick of ticks(); track tick.value) {
          <span class="tick">{{ tick.value | number: '1.0-0' }}</span>
        }
      </div>
      <div class="bars">
        <div class="grid" aria-hidden="true">
          @for (tick of ticks(); track tick.value) {
            <span class="grid-line"></span>
          }
        </div>
        @for (day of days(); track day.key) {
          <button
            type="button"
            class="col"
            [class.on]="day.key === selected()"
            [class.dim]="selected() !== null && day.key !== selected()"
            [class.zero]="!day.trips"
            [attr.data-day]="day.key"
            [attr.aria-pressed]="day.key === selected()"
            [attr.aria-label]="ariaFor(day)"
            (click)="pick(day)"
          >
            <span class="col-value">{{ value(day) | number: '1.0-0' }}</span>
            <span class="track">
              <span class="bar" [style.height.%]="height(day)"></span>
            </span>
            <span class="col-label">{{ labelFor(day) }}</span>
            <span class="col-trips">{{ day.trips }}</span>
          </button>
        }
      </div>
    </div>
    @if (singleDay()) {
      <p class="single" data-testid="chart-single">{{ 'ern.chart.singleDay' | t }}</p>
    }
  `,
  styles: `
    :host {
      display: block;
      background: var(--bg-card);
      border: 1px solid var(--line);
      border-radius: var(--radius-lg);
      padding: 18px 18px 12px;
    }
    .chart-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; margin-bottom: 14px; }
    h2 { margin: 0; font-size: 15px; letter-spacing: -0.01em; }
    .hint { margin: 4px 0 0; font-size: 12px; color: var(--text-faint); line-height: 1.5; }
    .clear {
      border: 1px solid var(--line); background: var(--bg-elev); color: var(--text-dim);
      border-radius: 999px; padding: 6px 12px; font-size: 12px; font-weight: 600; white-space: nowrap;
    }
    .plot { display: flex; gap: 10px; height: 210px; }
    .axis {
      display: flex; flex-direction: column; justify-content: space-between;
      padding-bottom: 34px; width: 34px; text-align: end; flex: none;
    }
    .tick { font-size: 10.5px; color: var(--text-faint); line-height: 1; }
    .bars { position: relative; flex: 1; min-width: 0; display: flex; align-items: stretch; gap: 4px; }
    .grid { position: absolute; inset: 0 0 34px; display: flex; flex-direction: column; justify-content: space-between; pointer-events: none; }
    .grid-line { border-top: 1px dashed var(--line); height: 0; }
    .col {
      position: relative; flex: 1; min-width: 0;
      display: flex; flex-direction: column; align-items: center; justify-content: flex-end;
      gap: 3px; padding: 0; border: 0; background: none; color: inherit;
      transition: opacity var(--dur-fast) var(--ease-out);
    }
    .col.dim { opacity: 0.42; }
    .col-value { font-size: 9.5px; color: var(--text-faint); font-weight: 600; }
    .col.zero .col-value { opacity: 0; }
    .track { flex: 1; width: 100%; display: flex; align-items: flex-end; justify-content: center; }
    .bar {
      width: 100%; max-width: 38px; min-height: 2px; border-radius: 6px 6px 3px 3px;
      background: linear-gradient(180deg, var(--brand), var(--brand-strong));
      transition: height var(--dur-med) var(--ease-out), filter var(--dur-fast);
    }
    .col.zero .bar { min-height: 2px; background: var(--line); }
    .col.on .bar { background: var(--accent); box-shadow: 0 0 0 2px var(--accent-soft); }
    .col:hover .bar { filter: brightness(1.12); }
    .col-label { font-size: 10.5px; color: var(--text-dim); white-space: nowrap; line-height: 1; max-width: 100%; overflow: hidden; text-overflow: ellipsis; }
    .col-trips { font-size: 9.5px; color: var(--text-faint); line-height: 1; }
    .col.on .col-label, .col.on .col-trips { color: var(--text); font-weight: 700; }
    .single { margin: 10px 2px 0; font-size: 11.5px; color: var(--text-faint); line-height: 1.5; }
    @media (max-width: 520px) {
      :host { padding: 16px 12px 10px; border-radius: var(--radius-md); }
      .plot { height: 180px; }
      .axis { width: 28px; }
      .col-trips { display: none; }
      .col-value { display: none; }
      .col.on .col-value { display: block; }
    }
  `,
})
export class EarningsChartComponent {
  private i18n = inject(I18nService);

  readonly days = signal<EarningsDay[]>([]);
  readonly selected = signal<string | null>(null);

  @Input({ required: true }) set data(value: EarningsDay[]) {
    this.days.set(value ?? []);
  }

  @Input() set active(value: string | null) {
    this.selected.set(value);
  }

  @Output() readonly pickDay = new EventEmitter<string | null>();

  readonly singleDay = computed(() => this.days().filter((day) => Number(day.trips) > 0).length === 1);

  readonly max = computed(() => this.niceMax(this.days().reduce((best, d) => Math.max(best, this.value(d)), 0)));

  readonly ticks = computed(() => {
    const max = this.max();
    return [max, max / 2, 0].map((value) => ({ value: Math.round(value) }));
  });

  value(day: EarningsDay): number {
    return Number(day.netEarnings) || 0;
  }

  height(day: EarningsDay): number {
    const max = this.max();
    const value = this.value(day);
    if (max <= 0) return 0;
    return Math.max(2, Math.round((value / max) * 100));
  }

  labelFor(day: EarningsDay): string {
    const date = this.parse(day.key);
    if (!date) return day.label ?? day.key;
    const locale = this.i18n.lang() === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB';
    const options: Intl.DateTimeFormatOptions =
      this.days().length > 8 ? { day: 'numeric' } : { weekday: 'short', day: 'numeric' };
    return new Intl.DateTimeFormat(locale, options).format(date);
  }

  ariaFor(day: EarningsDay): string {
    const label = this.labelFor(day);
    if (!Number(day.trips)) return `${label} · ${this.i18n.t('ern.chart.emptyDay')}`;
    return `${label} · ${this.i18n.tc('ern.count.trip', day.trips)} · ${this.value(day)}`;
  }

  pick(day: EarningsDay): void {
    const next = this.selected() === day.key ? null : day.key;
    this.selected.set(next);
    this.pickDay.emit(next);
  }

  clear(): void {
    this.selected.set(null);
    this.pickDay.emit(null);
  }

  private parse(key: string): Date | null {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(key ?? '');
    if (!match) return null;
    const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    return Number.isNaN(date.getTime()) ? null : date;
  }

  private niceMax(top: number): number {
    if (top <= 0) return 100;
    const step = Math.pow(10, Math.floor(Math.log10(top)));
    const scaled = top / step;
    const ladder = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
    const round = ladder.find((value) => scaled <= value) ?? 10;
    return round * step;
  }
}
