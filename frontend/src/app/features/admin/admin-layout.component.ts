import { Component } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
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
      </header>
      <nav class="tabs" [attr.aria-label]="'admin.sections' | t">
        <a routerLink="/admin" [routerLinkActiveOptions]="{ exact: true }" routerLinkActive="active" data-testid="admin-tab-overview">{{ 'admin.tabOverview' | t }}</a>
        <a routerLink="/admin/rides" routerLinkActive="active" data-testid="admin-tab-rides">{{ 'admin.tabRides' | t }}</a>
        <a routerLink="/admin/drivers" routerLinkActive="active" data-testid="admin-tab-drivers">{{ 'admin.tabDrivers' | t }}</a>
        <a routerLink="/admin/riders" routerLinkActive="active" data-testid="admin-tab-riders">{{ 'admin.tabRiders' | t }}</a>
      </nav>
      <router-outlet />
    </div>
  `,
  styles: [ADMIN_STYLES + `
    .page { padding: calc(env(safe-area-inset-top, 0px) + 74px) 16px 110px; max-width: 1040px; margin: 0 auto; animation: fade-up var(--dur-med) var(--ease-out); }
  `],
})
export class AdminLayoutComponent {}
