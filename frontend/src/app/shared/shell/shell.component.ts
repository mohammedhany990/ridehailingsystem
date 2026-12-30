import { Component, OnDestroy, OnInit, computed, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { TPipe } from '../t.pipe';
import { ToastHostComponent } from '../toast/toast-host.component';
import { ThemeService } from '../../core/theme.service';
import { I18nService } from '../../core/i18n.service';
import { NotificationService } from '../../core/notification.service';
import { notificationText } from '../../core/notification-text';
import { AppNotification } from '../../core/models';
import { AuthService } from '../../core/auth.service';
import { ProfileService } from '../../core/profile.service';
import { ConnectivityService } from '../../core/connectivity.service';

@Component({
  selector: 'app-shell',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, TPipe, ToastHostComponent],
  template: `
    @if (!roleKnown()) {
      <div class="app-loading" data-testid="app-loading" role="status" [attr.aria-label]="'common.loading' | t">
        <span class="app-loading-spinner" aria-hidden="true"></span>
        <span class="app-loading-label">{{ 'common.loading' | t }}</span>
      </div>
    } @else {
    <div class="shell">
      <header class="topbar">
        <span class="brand">{{ 'app.name' | t }}</span>
        <div class="top-actions">
          <button class="icon-btn bell" type="button" (click)="notifications.togglePanel()" data-testid="bell" [attr.aria-label]="'aria.notifications' | t">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/></svg>
            @if (notifications.unreadCount() > 0) {
              <span class="badge" data-testid="bell-badge">{{ notifications.unreadCount() > 9 ? '9+' : notifications.unreadCount() }}</span>
            }
          </button>
          <button class="icon-btn" type="button" (click)="switchLanguage()" data-testid="lang-toggle" [attr.aria-label]="'aria.language' | t">
            {{ i18n.lang() === 'en' ? 'ع' : 'EN' }}
          </button>
          <button class="icon-btn" type="button" (click)="theme.toggle()" data-testid="theme-toggle" [attr.aria-label]="'aria.theme' | t">
            @if (theme.theme() === 'dark') {
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>
            } @else {
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8Z"/></svg>
            }
          </button>
        </div>
      </header>
      @if (connectivity.offline()) {
        <div class="conn-banner" data-testid="offline-banner" role="status">
          <span>{{ 'conn.offline' | t }}</span>
          <button type="button" class="conn-retry" data-testid="offline-retry" (click)="connectivity.retry()">{{ 'conn.retry' | t }}</button>
        </div>
      }
      <main class="content">
        <router-outlet />
      </main>
      @if (notifications.panelOpen()) {
        <div class="notif-panel" data-testid="notif-panel" role="dialog">
          @if (notifications.notifications().length === 0) {
            <p class="notif-empty">{{ 'notif.empty' | t }}</p>
          }
          @for (n of notifications.notifications().slice(0, 30); track n.id) {
            <div class="notif-item" [class.unread]="!n.read" data-testid="notif-item">
              <strong>{{ notifTitle(n) }}</strong>
              <span>{{ notifBody(n) }}</span>
            </div>
          }
        </div>
      }
      <app-toast-host />
      @if (!inConsole()) {
      <nav class="bottom-nav" [attr.aria-label]="'aria.mainNav' | t">
        <a routerLink="/" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 10.5 12 3l9 7.5V21H3Z"/></svg>
          <span>{{ 'nav.home' | t }}</span>
        </a>
        <a routerLink="/trips" routerLinkActive="active">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/></svg>
          <span>{{ 'nav.trips' | t }}</span>
        </a>
        @if (role() === 'DRIVER') {
          <a routerLink="/earnings" routerLinkActive="active">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v20M17 6.5c0-2-2.2-3-5-3s-5 1-5 3 2 2.8 5 3.5 5 1.5 5 3.5-2.2 3-5 3-5-1-5-3"/></svg>
            <span>{{ 'nav.earnings' | t }}</span>
          </a>
        }
        @if (role() === 'ADMIN') {
          <a routerLink="/admin" routerLinkActive="active">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/></svg>
            <span>{{ 'nav.admin' | t }}</span>
          </a>
        }
        <a routerLink="/profile" routerLinkActive="active">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 5-6 8-6s6.5 2 8 6"/></svg>
          <span>{{ 'nav.profile' | t }}</span>
        </a>
      </nav>
      }
    </div>
    }
  `,
  styles: `
    .shell { display: flex; flex-direction: column; height: 100dvh; }
    .app-loading {
      display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px;
      height: 100dvh; background: var(--bg); color: var(--text-dim);
    }
    .app-loading-spinner {
      width: 26px; height: 26px; border-radius: 50%;
      border: 2px solid var(--line); border-top-color: var(--brand-strong);
      animation: app-loading-spin 0.8s linear infinite;
    }
    .app-loading-label { font-size: 13px; font-weight: 600; letter-spacing: 0.01em; }
    @keyframes app-loading-spin { to { transform: rotate(360deg); } }
    @media (prefers-reduced-motion: reduce) { .app-loading-spinner { animation-duration: 2.4s; } }
    .topbar {
      position: absolute; top: 0; left: 0; right: 0; z-index: 500;
      display: flex; justify-content: space-between; align-items: center;
      padding: calc(env(safe-area-inset-top, 0px) + 14px) 18px 14px;
      pointer-events: none;
    }
    .topbar > * { pointer-events: auto; }
    .brand {
      font-weight: 800; font-size: 22px; letter-spacing: -0.02em;
      background: var(--bg-glass); backdrop-filter: blur(14px);
      padding: 6px 14px; border-radius: var(--radius-lg); border: 1px solid var(--line);
    }
    .top-actions { display: flex; gap: 8px; }
    .icon-btn {
      width: 40px; height: 40px; border-radius: 50%;
      background: var(--bg-glass); backdrop-filter: blur(14px);
      border: 1px solid var(--line); color: var(--text);
      display: grid; place-items: center; font-weight: 700; font-size: 13px;
      transition: transform var(--dur-fast) var(--ease-out), background var(--dur-fast);
    }
    .icon-btn:hover { transform: translateY(-1px); }
    .icon-btn:active { transform: scale(0.94); }
    .content { flex: 1; min-height: 0; position: relative; overflow-y: auto; }
    .conn-banner {
      position: absolute; top: calc(env(safe-area-inset-top, 0px) + 62px); inset-inline: 12px; z-index: 640;
      display: flex; align-items: center; justify-content: space-between; gap: 12px;
      padding: 10px 14px; border-radius: var(--radius-md);
      background: var(--bg-elev); border: 1px solid var(--danger, #e5484d);
      box-shadow: var(--shadow-lg); font-size: 12.5px; font-weight: 600;
    }
    .conn-retry {
      border: 1px solid var(--line); background: var(--bg-glass); color: var(--text);
      border-radius: var(--radius-sm, 10px); padding: 6px 12px; font-weight: 700; font-size: 12px;
    }
    .bell { position: relative; }
    .badge { position: absolute; top: -3px; inset-inline-end: -3px; min-width: 17px; height: 17px; padding: 0 4px; border-radius: 9px; background: var(--danger, #e5484d); color: #fff; font-size: 10.5px; font-weight: 700; display: grid; place-items: center; }
    .notif-panel {
      position: absolute; top: calc(env(safe-area-inset-top, 0px) + 64px); inset-inline: 12px; z-index: 650; max-height: 60vh; overflow-y: auto;
      background: var(--bg-elev); border: 1px solid var(--line); border-radius: var(--radius-md); box-shadow: var(--shadow-lg); padding: 6px;
    }
    .notif-item { display: flex; flex-direction: column; gap: 2px; padding: 10px 12px; border-radius: var(--radius-sm, 10px); }
    .notif-item.unread { background: var(--bg-glass); }
    .notif-item strong { font-size: 13.5px; }
    .notif-item span { font-size: 12.5px; color: var(--text-dim); }
    .notif-empty { margin: 0; padding: 14px; text-align: center; color: var(--text-dim); font-size: 13px; }
    .bottom-nav {
      position: absolute; bottom: 0; left: 0; right: 0; z-index: 500;
      display: flex; justify-content: space-around;
      padding: 10px 12px calc(env(safe-area-inset-bottom, 0px) + 12px);
      background: var(--bg-elev);
      border-top: 1px solid var(--line);
      box-shadow: 0 -8px 24px rgba(0, 0, 0, 0.18);
    }
    .bottom-nav a {
      display: flex; flex-direction: column; align-items: center; gap: 3px;
      color: var(--text-faint); text-decoration: none; font-size: 11px; font-weight: 600;
      padding: 4px 14px; border-radius: var(--radius-md);
      transition: color var(--dur-fast), transform var(--dur-fast) var(--ease-spring);
    }
    .bottom-nav a.active { color: var(--brand-strong); }
    [data-theme='light'] .bottom-nav a.active { color: var(--brand); }
    .bottom-nav a:active { transform: scale(0.92); }
  `,
})
export class ShellComponent implements OnInit, OnDestroy {
  readonly theme = inject(ThemeService);
  readonly i18n = inject(I18nService);
  readonly notifications = inject(NotificationService);
  readonly connectivity = inject(ConnectivityService);
  readonly auth = inject(AuthService);
  private profile = inject(ProfileService);
  private router = inject(Router);

  /** The operations console carries its own chrome, so the consumer tab bar stays out of it. */
  inConsole(): boolean {
    return this.router.url.startsWith('/admin');
  }

  /** No layout decision until the profile has answered: a driver must never see the rider home first. */
  readonly roleKnown = computed(() => this.profile.roleKnown());
  /** The profile's role, with the token's claim as the fallback when the profile request failed. */
  readonly role = computed(() => this.profile.profile()?.role ?? this.auth.currentRole());

  ngOnInit(): void {
    this.notifications.refreshUnread().subscribe({ error: () => {} });
    this.notifications.load().subscribe({ error: () => {} });
    this.notifications.connect();
    this.profile.ensureLoaded().subscribe({ error: () => {} });
  }

  ngOnDestroy(): void {
    this.notifications.disconnect();
  }

  switchLanguage(): void {
    this.i18n.toggle();
    this.profile.setLanguage(this.i18n.lang()).subscribe({ error: () => {} });
  }

  notifTitle(n: AppNotification): string {
    return notificationText(n, this.i18n.lang()).title;
  }

  notifBody(n: AppNotification): string {
    return notificationText(n, this.i18n.lang()).body;
  }
}
