import { Component, OnInit, inject, input, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AdminService, AdminUserRow } from '../../core/admin.service';
import { I18nService } from '../../core/i18n.service';
import { ToastService } from '../../core/toast.service';
import { TPipe } from '../../shared/t.pipe';
import { LDatePipe } from '../../shared/ldate.pipe';
import { ADMIN_STYLES } from './admin.styles';

@Component({
  selector: 'app-admin-accounts',
  standalone: true,
  imports: [DecimalPipe, RouterLink, TPipe, LDatePipe],
  template: `
    <section class="panel">
      <div class="toolbar">
        <label class="field" style="flex: 1 1 240px;">
          <span>{{ 'admin.searchPeople' | t }}</span>
          <input type="text" [value]="search()" (input)="search.set(value($event))" (keyup.enter)="apply()" [placeholder]="'admin.searchPeopleHint' | t" data-testid="people-search">
        </label>
        <button type="button" class="btn primary" (click)="apply()" data-testid="people-apply">{{ 'admin.apply' | t }}</button>
      </div>
    </section>

    @if (loading()) {
      <p class="empty">{{ 'common.loading' | t }}…</p>
    } @else if (rows().length === 0) {
      <p class="empty" data-testid="people-empty">{{ 'admin.noPeople' | t }}</p>
    } @else {
      <div class="list" data-testid="people-list">
        @for (person of rows(); track person.id) {
          <a class="row" [routerLink]="['/admin', role().toLowerCase() + 's', person.id]" [attr.data-testid]="'person-row-' + person.id">
            <div class="who">
              <div class="line">
                <strong>{{ person.name }}</strong>
                @if (person.suspended) { <span class="pill CANCELLED" data-testid="suspended-pill">{{ 'admin.suspended' | t }}</span> }
              </div>
              <span>{{ person.email }} · <span dir="ltr">{{ person.phone }}</span></span>
            </div>
            <span class="when">{{ person.createdAt | ldate: 'dateTime': true }}</span>
            <span class="money">
              @if (person.rating !== null) { ★ {{ person.rating | number: '1.1-1' }} } @else { — }
            </span>
            <span class="chev">›</span>
          </a>
        }
      </div>
      <div class="pager">
        <span data-testid="people-count">{{ total() }} {{ 'admin.peopleFound' | t }}</span>
        <div style="display: flex; gap: 8px;">
          <button type="button" class="btn" [disabled]="page() === 0" (click)="go(page() - 1)">{{ 'admin.prev' | t }}</button>
          <button type="button" class="btn" [disabled]="(page() + 1) * size() >= total()" (click)="go(page() + 1)">{{ 'admin.next' | t }}</button>
        </div>
      </div>
    }
  `,
  styles: [ADMIN_STYLES],
})
export class AdminAccountsComponent implements OnInit {
  private admin = inject(AdminService);
  private i18n = inject(I18nService);
  private toast = inject(ToastService);

  readonly role = input.required<string>();
  readonly rows = signal<AdminUserRow[]>([]);
  readonly total = signal(0);
  readonly page = signal(0);
  readonly size = signal(20);
  readonly loading = signal(true);
  readonly search = signal('');

  ngOnInit(): void {
    this.load();
  }

  apply(): void {
    this.page.set(0);
    this.load();
  }

  go(page: number): void {
    this.page.set(Math.max(page, 0));
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.admin.users({ q: this.search().trim(), role: this.role(), page: this.page(), size: this.size() }).subscribe({
      next: (result) => {
        this.rows.set(result.items);
        this.total.set(result.total);
        this.size.set(result.size);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.toast.show({ body: this.i18n.api(err, 'admin.loadFailed'), tone: 'error' });
      },
    });
  }

  value(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }
}
