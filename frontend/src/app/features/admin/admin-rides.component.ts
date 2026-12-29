import { Component, OnInit, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AdminRideRow, AdminService, AdminUserRow } from '../../core/admin.service';
import { I18nService } from '../../core/i18n.service';
import { ToastService } from '../../core/toast.service';
import { TPipe } from '../../shared/t.pipe';
import { CurPipe } from '../../shared/cur.pipe';
import { LDatePipe } from '../../shared/ldate.pipe';
import { ADMIN_STYLES } from './admin.styles';

const STATUSES = ['REQUESTED', 'ACCEPTED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'];
const PAGE_SIZE = 20;

@Component({
  selector: 'app-admin-rides',
  standalone: true,
  imports: [RouterLink, DecimalPipe, TPipe, CurPipe, LDatePipe],
  template: `
    <section class="panel">
      <div class="chips" role="group" [attr.aria-label]="'admin.status' | t">
        <button type="button" class="chip" [class.on]="status() === ''" (click)="setStatus('')" data-testid="filter-all">{{ 'admin.allStatuses' | t }}</button>
        @for (s of statuses; track s) {
          <button type="button" class="chip" [class.on]="status() === s" (click)="setStatus(s)" [attr.data-testid]="'filter-' + s">{{ 'status.' + s | t }}</button>
        }
      </div>
      <div class="toolbar" style="margin-top: 12px;">
        <label class="field">
          <span>{{ 'admin.from' | t }}</span>
          <input type="date" [value]="from()" (change)="from.set(value($event))" data-testid="filter-from">
        </label>
        <label class="field">
          <span>{{ 'admin.to' | t }}</span>
          <input type="date" [value]="to()" (change)="to.set(value($event))" data-testid="filter-to">
        </label>
        <label class="field" style="flex: 1 1 200px;">
          <span>{{ 'admin.rideId' | t }}</span>
          <input type="text" [value]="search()" (input)="search.set(value($event))" (keyup.enter)="apply()" [placeholder]="'admin.rideIdHint' | t" data-testid="filter-search">
        </label>
        <button type="button" class="btn primary" (click)="apply()" data-testid="filter-apply">{{ 'admin.apply' | t }}</button>
        <button type="button" class="btn" (click)="reset()" data-testid="filter-reset">{{ 'admin.reset' | t }}</button>
      </div>
    </section>

    @if (loading()) {
      <p class="empty">{{ 'common.loading' | t }}…</p>
    } @else if (rows().length === 0) {
      <p class="empty" data-testid="rides-empty">{{ 'admin.noRides' | t }}</p>
    } @else {
      <div class="list" data-testid="rides-list">
        @for (ride of rows(); track ride.id) {
          <a class="row" [routerLink]="[ride.id]" [attr.data-testid]="'ride-row-' + ride.id">
            <div class="who">
              <div class="line">
                <span class="pill" [class]="'pill ' + ride.status">{{ 'status.' + ride.status | t }}</span>
                <strong class="mono">{{ shortId(ride.id) }}</strong>
              </div>
              <span>{{ name(ride.riderId) }} → {{ ride.driverId ? name(ride.driverId) : ('admin.noDriver' | t) }}</span>
            </div>
            <span class="when">{{ ride.requestedAt | ldate: 'dateTime': true }}</span>
            <span class="money">
              @if (ride.fareTotal !== null) { {{ ride.fareTotal | number: '1.0-2' }} {{ ride.currency | cur }} }
              @else if (ride.estimatedFare !== null) { ~{{ ride.estimatedFare | number: '1.0-2' }} {{ ride.currency | cur }} }
              @else { — }
            </span>
            <span class="chev">›</span>
          </a>
        }
      </div>
      <div class="pager">
        <span data-testid="rides-count">{{ total() }} {{ 'admin.ridesFound' | t }}</span>
        <div style="display: flex; gap: 8px;">
          <button type="button" class="btn" [disabled]="page() === 0" (click)="go(page() - 1)" data-testid="rides-prev">{{ 'admin.prev' | t }}</button>
          <button type="button" class="btn" [disabled]="(page() + 1) * size() >= total()" (click)="go(page() + 1)" data-testid="rides-next">{{ 'admin.next' | t }}</button>
        </div>
      </div>
    }
  `,
  styles: [ADMIN_STYLES],
})
export class AdminRidesComponent implements OnInit {
  private admin = inject(AdminService);
  private i18n = inject(I18nService);
  private toast = inject(ToastService);

  readonly statuses = STATUSES;
  readonly rows = signal<AdminRideRow[]>([]);
  readonly total = signal(0);
  readonly page = signal(0);
  readonly size = signal(PAGE_SIZE);
  readonly loading = signal(true);
  readonly status = signal('');
  readonly from = signal('');
  readonly to = signal('');
  readonly search = signal('');
  private readonly names = signal<Record<string, string>>({});

  ngOnInit(): void {
    this.load();
  }

  setStatus(value: string): void {
    this.status.set(value);
    this.page.set(0);
    this.load();
  }

  apply(): void {
    this.page.set(0);
    this.load();
  }

  reset(): void {
    this.status.set('');
    this.from.set('');
    this.to.set('');
    this.search.set('');
    this.page.set(0);
    this.load();
  }

  go(page: number): void {
    this.page.set(Math.max(page, 0));
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.admin
      .rides({
        status: this.status(),
        from: this.from(),
        to: this.to(),
        q: this.search().trim(),
        page: this.page(),
        size: this.size(),
      })
      .subscribe({
        next: (result) => {
          this.rows.set(result.items);
          this.total.set(result.total);
          this.size.set(result.size);
          this.loading.set(false);
          this.resolveNames(result.items);
        },
        error: (err) => {
          this.loading.set(false);
          this.toast.show({ body: this.i18n.api(err, 'admin.loadFailed'), tone: 'error' });
        },
      });
  }

  private resolveNames(rows: AdminRideRow[]): void {
    const ids = new Set<string>();
    for (const row of rows) {
      ids.add(row.riderId);
      if (row.driverId) ids.add(row.driverId);
    }
    const known = this.names();
    const missing = [...ids].filter((id) => !known[id]);
    if (missing.length === 0) return;
    this.admin.usersByIds(missing).subscribe({
      next: (users: AdminUserRow[]) => {
        const next = { ...this.names() };
        for (const user of users) next[user.id] = user.name;
        this.names.set(next);
      },
      error: () => {},
    });
  }

  name(id: string): string {
    return this.names()[id] ?? this.shortId(id);
  }

  shortId(id: string): string {
    return id ? id.slice(0, 8) : '';
  }

  value(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }
}
