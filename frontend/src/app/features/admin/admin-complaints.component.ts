import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AdminAuditRow, AdminComplaintDetail, AdminComplaintRow, AdminService, AdminUserRow } from '../../core/admin.service';
import { I18nService } from '../../core/i18n.service';
import { ToastService } from '../../core/toast.service';
import { TPipe } from '../../shared/t.pipe';
import { LDatePipe } from '../../shared/ldate.pipe';
import { ADMIN_STYLES } from './admin.styles';

const CATEGORIES = ['SAFETY', 'DRIVER_BEHAVIOUR', 'FARE', 'ROUTE', 'OTHER'];
const STATUSES = ['OPEN', 'IN_REVIEW', 'RESOLVED', 'DISMISSED'];

@Component({
  selector: 'app-admin-complaints',
  standalone: true,
  imports: [RouterLink, TPipe, LDatePipe],
  template: `
    <section class="panel">
      <div class="toolbar">
        <div class="chips" style="flex: 1 1 auto;">
          <button type="button" class="chip" [class.on]="status() === ''" (click)="setStatus('')" data-testid="complaints-all">{{ 'admin.all' | t }}</button>
          @for (option of statuses; track option) {
            <button type="button" class="chip" [class.on]="status() === option" (click)="setStatus(option)" [attr.data-testid]="'complaints-filter-' + option">{{ statusLabel(option) }}</button>
          }
        </div>
        <button type="button" class="btn primary" (click)="openForm()" data-testid="complaint-new">{{ 'admin.logComplaint' | t }}</button>
      </div>
    </section>

    <div class="split">
      <section class="panel">
        <h2>{{ 'admin.complaints' | t }}</h2>
        @if (loading()) {
          <p class="empty">{{ 'common.loading' | t }}…</p>
        } @else if (rows().length === 0) {
          <p class="empty" data-testid="complaints-empty">{{ 'admin.noComplaints' | t }}</p>
        } @else {
          <div class="list" data-testid="complaints-list">
            @for (row of rows(); track row.id) {
              <button type="button" class="row complaint" [class.sel]="detail()?.complaint?.id === row.id" (click)="select(row.id)" [attr.data-testid]="'complaint-row-' + row.id">
                <div class="who">
                  <div class="line">
                    <strong>{{ categoryLabel(row.category) }}</strong>
                    <span class="pill" [class]="'pill ' + row.status">{{ statusLabel(row.status) }}</span>
                  </div>
                  <span dir="auto">{{ row.body }}</span>
                </div>
                <span class="when">{{ row.createdAt | ldate: 'dateTime': true }}</span>
              </button>
            }
          </div>
        }
      </section>

      <section class="panel">
        @if (detail(); as d) {
          <h2>{{ 'admin.complaint' | t }}</h2>
          <div style="display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 10px;">
            <span class="pill" [class]="'pill ' + d.complaint.status" data-testid="complaint-status">{{ statusLabel(d.complaint.status) }}</span>
            <span class="pill">{{ categoryLabel(d.complaint.category) }}</span>
          </div>
          <p class="body" dir="auto" data-testid="complaint-body">{{ d.complaint.body }}</p>
          <dl class="kv">
            <dt>{{ 'admin.ride' | t }}</dt>
            <dd><a class="mono" [routerLink]="['/admin/rides', d.complaint.rideId]" data-testid="complaint-ride">{{ d.complaint.rideId }}</a></dd>
            <dt>{{ 'admin.rider' | t }}</dt>
            <dd data-testid="complaint-rider">{{ personName(d.complaint.riderId) }}</dd>
            <dt>{{ 'admin.driver' | t }}</dt>
            <dd data-testid="complaint-driver">{{ d.complaint.driverId ? personName(d.complaint.driverId) : ('admin.noDriver' | t) }}</dd>
            <dt>{{ 'admin.logged' | t }}</dt>
            <dd>{{ d.complaint.createdAt | ldate: 'dateTime': true }} · {{ d.complaint.createdByEmail }}</dd>
          </dl>

          @if (d.complaint.resolution) {
            <div class="resolution" data-testid="complaint-resolution">
              <strong>{{ 'admin.resolution' | t }}</strong>
              <p dir="auto">{{ d.complaint.resolution }}</p>
              <span class="meta">{{ d.complaint.resolvedByEmail }} · {{ d.complaint.resolvedAt | ldate: 'dateTime': true }}</span>
            </div>
          }

          @if (d.complaint.status === 'OPEN' || d.complaint.status === 'IN_REVIEW') {
            <div class="actions">
              @if (d.complaint.status === 'OPEN') {
                <button type="button" class="btn" (click)="move('IN_REVIEW')" data-testid="complaint-review">{{ 'admin.startReview' | t }}</button>
              }
              <button type="button" class="btn primary" (click)="ask('RESOLVED')" data-testid="complaint-resolve">{{ 'admin.resolve' | t }}</button>
              <button type="button" class="btn danger" (click)="ask('DISMISSED')" data-testid="complaint-dismiss">{{ 'admin.dismiss' | t }}</button>
            </div>
          }

          <h2 style="margin-top: 16px;">{{ 'admin.adminActions' | t }}</h2>
          @if (d.adminActions.length === 0) {
            <p class="sub">{{ 'admin.auditEmptyAccount' | t }}</p>
          } @else {
            <div data-testid="complaint-audit">
              @for (entry of d.adminActions; track entry.id) {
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
        } @else {
          <p class="empty" data-testid="complaint-none">{{ 'admin.pickComplaint' | t }}</p>
        }
      </section>
    </div>

    @if (formOpen()) {
      <div class="sheet-backdrop" (click)="closeForm()">
        <div class="sheet" (click)="$event.stopPropagation()" role="dialog" aria-modal="true" data-testid="complaint-form">
          <h3>{{ 'admin.logComplaint' | t }}</h3>
          <p class="hint">{{ 'admin.logComplaintHint' | t }}</p>
          <label class="field">
            <span>{{ 'admin.rideId' | t }}</span>
            <input type="text" [value]="formRide()" (input)="formRide.set(value($event))" data-testid="complaint-form-ride">
          </label>
          <label class="field" style="margin-top: 10px;">
            <span>{{ 'admin.category' | t }}</span>
            <select [value]="formCategory()" (change)="formCategory.set(value($event))" data-testid="complaint-form-category">
              @for (option of categories; track option) {
                <option [value]="option">{{ categoryLabel(option) }}</option>
              }
            </select>
          </label>
          <label class="field" style="margin-top: 10px;">
            <span>{{ 'admin.whatWasSaid' | t }}</span>
            <textarea [value]="formBody()" (input)="formBody.set(value($event))" data-testid="complaint-form-body"></textarea>
          </label>
          <label class="field" style="margin-top: 10px;">
            <span>{{ 'admin.reason' | t }}</span>
            <input type="text" [value]="formReason()" (input)="formReason.set(value($event))" [placeholder]="'admin.reasonHint' | t" data-testid="complaint-form-reason">
          </label>
          <div class="actions">
            <button type="button" class="btn" (click)="closeForm()" data-testid="complaint-form-dismiss">{{ 'common.cancel' | t }}</button>
            <button type="button" class="btn primary" [disabled]="!canLog() || submitting()" (click)="submitForm()" data-testid="complaint-form-save">{{ 'admin.confirm' | t }}</button>
          </div>
        </div>
      </div>
    }

    @if (pending(); as next) {
      <div class="sheet-backdrop" (click)="closeSheet()">
        <div class="sheet" (click)="$event.stopPropagation()" role="dialog" aria-modal="true" data-testid="complaint-sheet">
          <h3>{{ next === 'RESOLVED' ? ('admin.resolve' | t) : ('admin.dismiss' | t) }}</h3>
          <p class="hint">{{ 'admin.resolutionHint' | t }}</p>
          <label class="field">
            <span>{{ 'admin.resolution' | t }}</span>
            <textarea [value]="resolution()" (input)="resolution.set(value($event))" data-testid="complaint-resolution-input"></textarea>
          </label>
          <div class="actions">
            <button type="button" class="btn" (click)="closeSheet()" data-testid="complaint-sheet-dismiss">{{ 'common.cancel' | t }}</button>
            <button type="button" class="btn primary" [disabled]="!resolution().trim() || submitting()" (click)="submitStatus(next)" data-testid="complaint-sheet-confirm">{{ 'admin.confirm' | t }}</button>
          </div>
        </div>
      </div>
    }
  `,
  styles: [ADMIN_STYLES + `
    .split { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 12px; }
    .row.complaint { width: 100%; text-align: start; background: var(--bg-elev); cursor: pointer; }
    .row.complaint.sel { border-color: var(--brand); background: var(--brand-soft); }
    .row .line { display: flex; align-items: center; gap: 8px; }
    .row .who span { display: block; }
    .body { font-size: 13.5px; line-height: 1.5; margin: 0 0 12px; }
    .resolution { margin-top: 12px; border: 1px solid var(--line); border-radius: var(--radius-sm); padding: 10px 12px; background: var(--bg-soft); }
    .resolution p { margin: 4px 0; font-size: 13px; }
    .resolution .meta { font-size: 11.5px; color: var(--text-dim); }
    .pill.OPEN { color: var(--warn); border-color: var(--warn); }
    .pill.IN_REVIEW { color: var(--brand-strong); border-color: var(--brand); }
    .pill.RESOLVED { color: var(--accent); border-color: var(--accent); background: var(--accent-soft); }
    .pill.DISMISSED { color: var(--text-dim); }
    select { width: 100%; }
    @media (max-width: 860px) {
      .split { grid-template-columns: 1fr; }
    }
  `],
})
export class AdminComplaintsComponent implements OnInit {
  private admin = inject(AdminService);
  private i18n = inject(I18nService);
  private toast = inject(ToastService);

  readonly categories = CATEGORIES;
  readonly statuses = STATUSES;

  readonly rows = signal<AdminComplaintRow[]>([]);
  readonly detail = signal<AdminComplaintDetail | null>(null);
  readonly loading = signal(true);
  readonly status = signal('');
  readonly formOpen = signal(false);
  readonly formRide = signal('');
  readonly formCategory = signal(CATEGORIES[0]);
  readonly formBody = signal('');
  readonly formReason = signal('');
  readonly pending = signal<string | null>(null);
  readonly resolution = signal('');
  readonly submitting = signal(false);
  private readonly people = signal<Record<string, AdminUserRow>>({});

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.admin.complaints({ status: this.status() }).subscribe({
      next: (result) => {
        this.rows.set(result.items);
        this.loading.set(false);
        this.resolveNames(result.items);
        if (!this.detail() && result.items.length > 0) this.select(result.items[0].id);
      },
      error: (err) => {
        this.loading.set(false);
        this.toast.show({ body: this.i18n.api(err, 'admin.loadFailed'), tone: 'error' });
      },
    });
  }

  setStatus(value: string): void {
    this.status.set(value);
    this.load();
  }

  select(complaintId: string): void {
    this.admin.complaint(complaintId).subscribe({
      next: (detail) => {
        this.detail.set(detail);
        this.resolveNames([detail.complaint]);
      },
      error: (err) => this.toast.show({ body: this.i18n.api(err, 'admin.loadFailed'), tone: 'error' }),
    });
  }

  openForm(): void {
    this.formRide.set('');
    this.formCategory.set(CATEGORIES[0]);
    this.formBody.set('');
    this.formReason.set('');
    this.formOpen.set(true);
  }

  closeForm(): void {
    this.formOpen.set(false);
  }

  canLog(): boolean {
    return this.formRide().trim().length > 0 && this.formBody().trim().length > 0 && this.formReason().trim().length > 0;
  }

  submitForm(): void {
    if (!this.canLog() || this.submitting()) return;
    this.submitting.set(true);
    this.admin.logComplaint({
      rideId: this.formRide().trim(),
      category: this.formCategory(),
      body: this.formBody().trim(),
      reason: this.formReason().trim(),
    }).subscribe({
      next: (detail) => {
        this.submitting.set(false);
        this.formOpen.set(false);
        this.detail.set(detail);
        this.toast.show({ body: this.i18n.t('admin.complaintLogged'), tone: 'notice', testId: 'complaint-logged' });
        this.load();
      },
      error: (err) => {
        this.submitting.set(false);
        this.toast.show({ body: this.i18n.api(err, 'admin.actionFailed'), tone: 'error' });
      },
    });
  }

  ask(next: string): void {
    this.resolution.set('');
    this.pending.set(next);
  }

  closeSheet(): void {
    this.pending.set(null);
  }

  move(next: string): void {
    const detail = this.detail();
    if (!detail || this.submitting()) return;
    this.submitting.set(true);
    this.admin.setComplaintStatus(detail.complaint.id, next, '').subscribe({
      next: (updated) => {
        this.submitting.set(false);
        this.detail.set(updated);
        this.load();
      },
      error: (err) => {
        this.submitting.set(false);
        this.toast.show({ body: this.i18n.api(err, 'admin.actionFailed'), tone: 'error' });
      },
    });
  }

  submitStatus(next: string): void {
    const detail = this.detail();
    if (!detail || !this.resolution().trim() || this.submitting()) return;
    this.submitting.set(true);
    this.admin.setComplaintStatus(detail.complaint.id, next, this.resolution().trim()).subscribe({
      next: (updated) => {
        this.submitting.set(false);
        this.pending.set(null);
        this.detail.set(updated);
        this.toast.show({ body: this.i18n.t('admin.actionDone'), tone: 'notice', testId: 'complaint-done' });
        this.load();
      },
      error: (err) => {
        this.submitting.set(false);
        this.toast.show({ body: this.i18n.api(err, 'admin.actionFailed'), tone: 'error' });
      },
    });
  }

  statusLabel(status: string): string {
    const key = `admin.complaintStatus.${status}`;
    const label = this.i18n.t(key);
    return label === key ? status : label;
  }

  categoryLabel(category: string): string {
    const key = `admin.complaintCategory.${category}`;
    const label = this.i18n.t(key);
    return label === key ? category : label;
  }

  actionLabel(action: string): string {
    const key = `admin.action.${action}`;
    const label = this.i18n.t(key);
    return label === key ? action.replaceAll('_', ' ') : label;
  }

  personName(id: string): string {
    return this.people()[id]?.name ?? id.slice(0, 8);
  }

  value(event: Event): string {
    return (event.target as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement).value;
  }

  private resolveNames(rows: AdminComplaintRow[]): void {
    const ids = rows.flatMap((row) => [row.riderId, row.driverId]).filter((id): id is string => !!id && !this.people()[id]);
    if (ids.length === 0) return;
    this.admin.usersByIds([...new Set(ids)]).subscribe({
      next: (people) => {
        const next = { ...this.people() };
        for (const person of people) next[person.id] = person;
        this.people.set(next);
      },
      error: () => undefined,
    });
  }
}
