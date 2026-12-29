import { AfterViewChecked, Component, ElementRef, inject } from '@angular/core';
import { I18nService } from '../../core/i18n.service';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { TPipe } from '../../shared/t.pipe';
import { ADMIN_STYLES } from './admin.styles';

@Component({
  selector: 'app-admin-layout',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, TPipe],
  template: `
    <div class="page">
      <header>
        <h1>{{ 'admin.console' | t }}</h1>
        <p class="sub">{{ 'admin.consoleSub' | t }}</p>
        <a class="exit" routerLink="/" data-testid="admin-exit">{{ 'admin.exitConsole' | t }}</a>
      </header>
      <nav class="tabs" [attr.aria-label]="'admin.sections' | t">
        <a routerLink="/admin" [routerLinkActiveOptions]="{ exact: true }" routerLinkActive="active" data-testid="admin-tab-overview">{{ 'admin.tabOverview' | t }}</a>
        <a routerLink="/admin/rides" routerLinkActive="active" data-testid="admin-tab-rides">{{ 'admin.tabRides' | t }}</a>
        <a routerLink="/admin/drivers" routerLinkActive="active" data-testid="admin-tab-drivers">{{ 'admin.tabDrivers' | t }}</a>
        <a routerLink="/admin/riders" routerLinkActive="active" data-testid="admin-tab-riders">{{ 'admin.tabRiders' | t }}</a>
        <a routerLink="/admin/money" routerLinkActive="active" data-testid="admin-tab-money">{{ 'admin.tabMoney' | t }}</a>
        <a routerLink="/admin/complaints" routerLinkActive="active" data-testid="admin-tab-complaints">{{ 'admin.tabComplaints' | t }}</a>
        <a routerLink="/admin/audit" routerLinkActive="active" data-testid="admin-tab-audit">{{ 'admin.tabAudit' | t }}</a>
      </nav>
      <router-outlet />
    </div>
  `,
  styles: [ADMIN_STYLES + `
    .page { padding: calc(env(safe-area-inset-top, 0px) + 74px) 16px 110px; max-width: 1040px; margin: 0 auto; animation: fade-up var(--dur-med) var(--ease-out); }
    .exit { display: inline-block; margin-top: 8px; font-size: 12.5px; font-weight: 600; color: var(--text-dim); text-decoration: none; }
    .exit:hover { color: var(--brand-strong); }
    @media (max-width: 720px) {
      .tabs { padding-inline-end: 20px; mask-image: linear-gradient(to right, transparent 0, #000 20px, #000 calc(100% - 20px), transparent 100%); }
    }
  `],
})
export class AdminLayoutComponent implements AfterViewChecked {
  private router = inject(Router);
  private i18n = inject(I18nService);
  private host = inject(ElementRef<HTMLElement>);
  private lastKey = '';

  ngAfterViewChecked(): void {
    const key = `${this.router.url}|${this.i18n.lang()}`;
    if (key === this.lastKey) return;
    this.lastKey = key;
    setTimeout(() => {
      const active = (this.host.nativeElement as HTMLElement).querySelector('.tabs a.active') as HTMLElement | null;
      if (active) active.scrollIntoView({ block: 'nearest', inline: 'center' });
    }, 0);
  }
}
