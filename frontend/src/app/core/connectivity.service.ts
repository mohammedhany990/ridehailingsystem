import { Injectable, signal } from '@angular/core';

const FAILURES_BEFORE_OFFLINE = 2;

/**
 * Whether the app can reach the server. A single failed poll is normal and says nothing, so the
 * banner waits for two in a row; one successful request clears it. The browser's own offline event
 * is trusted immediately, because there the answer is not a guess.
 */
@Injectable({ providedIn: 'root' })
export class ConnectivityService {
  readonly offline = signal(typeof navigator !== 'undefined' && navigator.onLine === false);
  private failures = 0;

  constructor() {
    if (typeof window === 'undefined') return;
    window.addEventListener('offline', () => this.markOffline());
    window.addEventListener('online', () => this.recovered());
  }

  failed(): void {
    this.failures += 1;
    if (this.failures >= FAILURES_BEFORE_OFFLINE) this.markOffline();
  }

  recovered(): void {
    this.failures = 0;
    if (this.offline()) this.offline.set(false);
  }

  retry(): void {
    window.location.reload();
  }

  private markOffline(): void {
    this.failures = Math.max(this.failures, FAILURES_BEFORE_OFFLINE);
    this.offline.set(true);
  }
}
