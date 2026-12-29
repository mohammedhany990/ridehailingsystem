import { Component, OnInit, inject, input, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AdminAuditRow, AdminDriverProfile, AdminService, AdminUserRow } from '../../core/admin.service';
import { I18nService } from '../../core/i18n.service';
import { ToastService } from '../../core/toast.service';
import { TPipe } from '../../shared/t.pipe';
import { LDatePipe } from '../../shared/ldate.pipe';
import { ADMIN_STYLES } from './admin.styles';

type Action = 'suspend' | 'reinstate';

@Component({
  selector: 'app-admin-account-detail',
  standalone: true,
  imports: [DecimalPipe, RouterLink, TPipe, LDatePipe],
  template: `
    <a class="back" [routerLink]="['/admin', role().toLowerCase() + 's']" data-testid="account-back">‹ {{ 'admin.people' | t }}</a>
    @if (loading()) {
      <p class="empty">{{ 'common.loading' | t }}…</p>
    } @else if (!person()) {
      <p class="empty">{{ 'admin.accountNotFound' | t }}</p>
    } @else {
      @if (person(); as p) {
        <header>
          <h1 data-testid="account-name">{{ p.name }}</h1>
          <p class="sub">{{ p.email }} · <span dir="ltr">{{ p.phone }}</span></p>
          <div style="margin-top: 8px; display: flex; gap: 6px; flex-wrap: wrap;">
            <span class="pill">{{ roleLabel(p.role) }}</span>
            @if (p.suspended) { <span class="pill CANCELLED" data-testid="account-suspended">{{ 'admin.suspended' | t }}</span> }
          </div>
        </header>

        <div style="margin: 14px 0 16px; display: flex; gap: 8px;">
          @if (p.suspended) {
            <button type="button" class="btn primary" (click)="ask('reinstate')" data-testid="account-reinstate">{{ 'admin.reinstate' | t }}</button>
          } @else {
            <button type="button" class="btn danger" (click)="ask('suspend')" data-testid="account-suspend">{{ 'admin.suspend' | t }}</button>
          }
        </div>

        @if (p.suspended && p.suspensionReason) {
          <div class="notice" data-testid="account-suspension-reason">{{ 'admin.suspendedBecause' | t }}: {{ p.suspensionReason }}</div>
        }

        <div class="grid-2">
          <section class="panel">
            <h2>{{ 'admin.account' | t }}</h2>
            <dl class="kv">
              <dt>{{ 'admin.role' | t }}</dt>
              <dd>{{ roleLabel(p.role) }}</dd>
              <dt>{{ 'admin.rating' | t }}</dt>
              <dd>{{ p.rating !== null ? (p.rating | number: '1.1-1') : '—' }}</dd>
              <dt>{{ 'admin.joined' | t }}</dt>
              <dd>{{ p.createdAt | ldate: 'dateTime': true }}</dd>
            </dl>
          </section>

          @if (profile(); as d) {
            <section class="panel" data-testid="driver-profile">
              <h2>{{ 'admin.driverProfile' | t }}</h2>
              <dl class="kv">
                <dt>{{ 'admin.onlineState' | t }}</dt>
                <dd><span class="pill" [class]="'pill ' + statusTone(d.driverStatus)" data-testid="driver-status">{{ statusLabel(d.driverStatus) }}</span></dd>
                <dt>{{ 'admin.trips' | t }}</dt>
                <dd>{{ d.totalRides ?? 0 }}</dd>
                <dt>{{ 'admin.rating' | t }}</dt>
                <dd>{{ d.rating !== null ? (d.rating | number: '1.1-1') : '—' }} ({{ d.totalRatings ?? 0 }})</dd>
                <dt>{{ 'admin.license' | t }}</dt>
                <dd class="mono">{{ d.licenseNumber }}</dd>
              </dl>
              @if (d.vehicle; as v) {
                <h2 style="margin-top: 14px;">{{ 'admin.vehicle' | t }}</h2>
                <dl class="kv">
                  <dt>{{ 'admin.vehicleType' | t }}</dt>
                  <dd>{{ vehicleLabel(v.vehicleType) }}</dd>
                  <dt>{{ 'admin.plate' | t }}</dt>
                  <dd class="mono">{{ v.plateNumber }}</dd>
                  <dt>{{ 'admin.model' | t }}</dt>
                  <dd>{{ v.make }} {{ v.model }} · {{ v.color }} · {{ v.year }}</dd>
                </dl>
              } @else {
                <p class="sub">{{ 'admin.noVehicle' | t }}</p>
              }
            </section>
          }
        </div>

        <section class="panel">
          <h2>{{ 'admin.adminActions' | t }}</h2>
          @if (audit().length === 0) {
            <p class="sub">{{ 'admin.auditEmptyAccount' | t }}</p>
          } @else {
            @for (entry of audit(); track entry.id) {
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

    @if (pending(); as kind) {
      <div class="sheet-backdrop" (click)="closeSheet()">
        <div class="sheet" (click)="$event.stopPropagation()" role="dialog" aria-modal="true" data-testid="account-action-sheet">
          <h3>{{ kind === 'suspend' ? ('admin.suspend' | t) : ('admin.reinstate' | t) }}</h3>
          <p class="hint">{{ 'admin.reasonHint' | t }}</p>
          <label class="field">
            <span>{{ 'admin.reason' | t }}</span>
            <textarea [value]="reason()" (input)="reason.set(value($event))" data-testid="account-action-reason"></textarea>
          </label>
          <div class="actions">
            <button type="button" class="btn" (click)="closeSheet()" data-testid="account-action-dismiss">{{ 'common.cancel' | t }}</button>
            <button type="button" class="btn primary" [disabled]="!reason().trim() || submitting()" (click)="submit()" data-testid="account-action-confirm">{{ 'admin.confirm' | t }}</button>
          </div>
        </div>
      </div>
    }
  `,
  styles: [ADMIN_STYLES + `
    .back { display: inline-block; margin-bottom: 10px; color: var(--text-dim); text-decoration: none; font-size: 13px; font-weight: 600; }
    h1 { font-size: 20px; margin: 0 0 4px; }
    .notice { background: var(--danger-soft); border: 1px solid var(--danger); color: var(--danger); border-radius: var(--radius-sm); padding: 10px 12px; font-size: 13px; font-weight: 600; margin-bottom: 14px; }
  `],
})
export class AdminAccountDetailComponent implements OnInit {
  private admin = inject(AdminService);
  private i18n = inject(I18nService);
  private toast = inject(ToastService);

  readonly role = input.required<string>();
  readonly userId = input.required<string>();

  readonly person = signal<AdminUserRow | null>(null);
  readonly profile = signal<AdminDriverProfile | null>(null);
  readonly audit = signal<AdminAuditRow[]>([]);
  readonly loading = signal(true);
  readonly pending = signal<Action | null>(null);
  readonly reason = signal('');
  readonly submitting = signal(false);

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    const id = this.userId();
    this.loading.set(true);
    this.admin.user(id).subscribe({
      next: (user) => {
        this.person.set(user);
        this.loading.set(false);
        if (user.role === 'DRIVER') {
          this.admin.driverProfile(id).subscribe({ next: (d) => this.profile.set(d), error: () => this.profile.set(null) });
        }
      },
      error: (err) => {
        this.loading.set(false);
        this.toast.show({ body: this.i18n.api(err, 'admin.loadFailed'), tone: 'error' });
      },
    });
    this.admin.accountAudit(this.role(), id).subscribe({ next: (page) => this.audit.set(page.items), error: () => this.audit.set([]) });
  }

  ask(kind: Action): void {
    this.reason.set('');
    this.pending.set(kind);
  }

  closeSheet(): void {
    this.pending.set(null);
  }

  submit(): void {
    const kind = this.pending();
    const reason = this.reason().trim();
    if (!kind || !reason) return;
    this.submitting.set(true);
    const request = kind === 'suspend'
      ? this.admin.suspendUser(this.userId(), reason)
      : this.admin.reinstateUser(this.userId(), reason);
    request.subscribe({
      next: () => {
        this.submitting.set(false);
        this.pending.set(null);
        this.toast.show({ body: this.i18n.t('admin.actionDone'), tone: 'notice', testId: 'account-action-done' });
        this.load();
      },
      error: (err) => {
        this.submitting.set(false);
        this.toast.show({ body: this.i18n.api(err, 'admin.actionFailed'), tone: 'error' });
      },
    });
  }

  roleLabel(role: string): string {
    const key = 'admin.roleValue.' + role;
    const label = this.i18n.t(key);
    return label === key ? role : label;
  }

  statusLabel(status: string): string {
    const key = `admin.driverState.${status}`;
    const label = this.i18n.t(key);
    return label === key ? status : label;
  }

  statusTone(status: string): string {
    if (status === 'ON_RIDE') return 'IN_PROGRESS';
    if (status === 'AVAILABLE') return 'COMPLETED';
    return 'CANCELLED';
  }

  vehicleLabel(type: string): string {
    const key = `tier.${type}.label`;
    const label = this.i18n.t(key);
    return label === key ? type : label;
  }

  actionLabel(action: string): string {
    const key = `admin.action.${action}`;
    const label = this.i18n.t(key);
    return label === key ? action.replaceAll('_', ' ') : label;
  }

  value(event: Event): string {
    return (event.target as HTMLTextAreaElement).value;
  }
}
