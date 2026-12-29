import { Component, OnInit, inject, signal } from '@angular/core';
import { AdminAuditRow, AdminService } from '../../core/admin.service';
import { I18nService } from '../../core/i18n.service';
import { ToastService } from '../../core/toast.service';
import { TPipe } from '../../shared/t.pipe';
import { LDatePipe } from '../../shared/ldate.pipe';
import { ADMIN_STYLES } from './admin.styles';

interface AuditLine extends AdminAuditRow {
  service: 'RIDES' | 'PEOPLE' | 'MONEY';
}

const SERVICES = ['RIDES', 'PEOPLE', 'MONEY'] as const;

@Component({
  selector: 'app-admin-audit',
  standalone: true,
  imports: [TPipe, LDatePipe],
  template: `
    <section class="panel">
      <div class="toolbar">
        <div class="chips" style="flex: 1 1 auto;">
          <button type="button" class="chip" [class.on]="service() === ''" (click)="service.set('')" data-testid="audit-service-all">{{ 'admin.auditAll' | t }}</button>
          @for (option of services; track option) {
            <button type="button" class="chip" [class.on]="service() === option" (click)="service.set(option)" [attr.data-testid]="'audit-service-' + option">{{ serviceLabel(option) | t }}</button>
          }
        </div>
        <label class="field" style="flex: 0 1 220px;">
          <span>{{ 'admin.auditSearch' | t }}</span>
          <input type="text" [value]="search()" (input)="search.set(value($event))" [placeholder]="'admin.auditSearchHint' | t" data-testid="audit-search">
        </label>
      </div>
      <p class="sub" style="margin-top: 10px;" data-testid="audit-immutable">{{ 'admin.auditImmutable' | t }}</p>
    </section>

    <section class="panel">
      @if (loading()) {
        <p class="empty">{{ 'common.loading' | t }}…</p>
      } @else if (lines().length === 0) {
        <p class="empty" data-testid="audit-empty">{{ 'admin.auditNone' | t }}</p>
      } @else {
        <div class="audit-list" data-testid="audit-list">
          <div class="audit-head">
            <span>{{ 'admin.auditWhen' | t }}</span>
            <span>{{ 'admin.auditService' | t }}</span>
            <span>{{ 'admin.auditAction' | t }}</span>
            <span>{{ 'admin.auditActor' | t }}</span>
            <span>{{ 'admin.auditReason' | t }}</span>
          </div>
          @for (line of lines(); track line.service + line.id) {
            <div class="audit-line" [attr.data-testid]="'audit-line-' + line.id">
              <span class="when">{{ line.createdAt | ldate: 'dateTime': true }}</span>
              <span class="svc"><span class="pill" [class]="'pill svc-' + line.service">{{ serviceLabel(line.service) | t }}</span></span>
              <span class="act">
                <strong>{{ actionLabel(line.action) }}</strong>
                <span class="target mono" dir="ltr">{{ line.targetType }} · {{ shortId(line.targetId) }}</span>
              </span>
              <span class="actor" dir="ltr">{{ line.actorEmail }}</span>
              <span class="reason" dir="auto">{{ line.reason }}</span>
            </div>
          }
        </div>
        <div class="pager">
          <span data-testid="audit-count">{{ lines().length }} {{ 'admin.auditEntries' | t }}</span>
        </div>
      }
    </section>
  `,
  styles: [ADMIN_STYLES + `
    .audit-head, .audit-line {
      display: grid;
      grid-template-columns: 120px 96px minmax(0, 1.3fr) minmax(0, 1fr) minmax(0, 1.6fr);
      gap: 10px; align-items: start; padding: 9px 2px; border-bottom: 1px solid var(--line); font-size: 12.5px;
    }
    .audit-head { font-size: 11px; color: var(--text-dim); font-weight: 600; letter-spacing: 0.02em; }
    .audit-line:last-child { border-bottom: none; }
    .audit-line .when { color: var(--text-dim); }
    .audit-line .act { display: flex; flex-direction: column; gap: 2px; }
    .audit-line .target { font-size: 10.5px; color: var(--text-faint); }
    .audit-line .reason { overflow-wrap: anywhere; }
    .audit-line .actor { color: var(--text-dim); overflow-wrap: anywhere; }
    .pill.svc-RIDES { color: var(--brand-strong); border-color: var(--brand); }
    .pill.svc-PEOPLE { color: var(--accent); border-color: var(--accent); }
    .pill.svc-MONEY { color: var(--warn); border-color: var(--warn); }
    @media (max-width: 860px) {
      .audit-head { display: none; }
      .audit-line { grid-template-columns: 1fr auto; grid-template-areas: 'act svc' 'reason reason' 'meta meta'; row-gap: 4px; }
      .audit-line .act { grid-area: act; }
      .audit-line .svc { grid-area: svc; }
      .audit-line .reason { grid-area: reason; }
      .audit-line .when, .audit-line .actor { grid-area: meta; display: inline; font-size: 11px; }
    }
  `],
})
export class AdminAuditComponent implements OnInit {
  private admin = inject(AdminService);
  private i18n = inject(I18nService);
  private toast = inject(ToastService);

  readonly services = SERVICES;
  readonly all = signal<AuditLine[]>([]);
  readonly loading = signal(true);
  readonly service = signal<string>('');
  readonly search = signal('');

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    let pending = 3;
    const lines: AuditLine[] = [];
    const done = () => {
      pending -= 1;
      if (pending > 0) return;
      lines.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
      this.all.set(lines);
      this.loading.set(false);
    };
    const fail = (err: unknown) => {
      this.toast.show({ body: this.i18n.api(err, 'admin.loadFailed'), tone: 'error' });
      done();
    };
    this.admin.audit({ size: 200 }).subscribe({
      next: (page) => {
        lines.push(...page.items.map((row) => ({ ...row, service: 'RIDES' as const })));
        done();
      },
      error: fail,
    });
    this.admin.peopleAudit(200).subscribe({
      next: (page) => {
        lines.push(...page.items.map((row) => ({ ...row, service: 'PEOPLE' as const })));
        done();
      },
      error: fail,
    });
    this.admin.moneyAudit(200).subscribe({
      next: (rows) => {
        lines.push(...rows.map((row) => ({ ...row, service: 'MONEY' as const })));
        done();
      },
      error: fail,
    });
  }

  lines(): AuditLine[] {
    const wanted = this.search().trim().toLowerCase();
    return this.all()
      .filter((line) => !this.service() || line.service === this.service())
      .filter((line) => !wanted || [line.action, line.targetType, line.targetId, line.actorEmail, line.reason, line.details]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(wanted)));
  }

  serviceLabel(service: string): string {
    return `admin.auditService.${service}`;
  }

  actionLabel(action: string): string {
    const key = `admin.action.${action}`;
    const label = this.i18n.t(key);
    return label === key ? action.replaceAll('_', ' ').toLowerCase() : label;
  }

  shortId(id: string): string {
    return id && id.length > 12 ? `${id.slice(0, 8)}…` : id;
  }

  value(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }
}
