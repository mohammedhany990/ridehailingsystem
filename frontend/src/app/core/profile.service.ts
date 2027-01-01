import { Injectable, inject, signal } from '@angular/core';
import { ApiService } from './api.service';
import { Observable, of, shareReplay, tap } from 'rxjs';
import { Profile } from './models';
import { environment } from '../../environments/environment';

export type ProfileStatus = 'idle' | 'loading' | 'ready' | 'error';

@Injectable({ providedIn: 'root' })
export class ProfileService {
  private api = inject(ApiService);
  readonly profile = signal<Profile | null>(null);
  /** Where the session profile stands. The layout must not pick a side until this is no longer idle/loading. */
  readonly status = signal<ProfileStatus>('idle');
  private inFlight: Observable<Profile> | null = null;

  load(): Observable<Profile> {
    console.debug('[profile-http] GET /api/auth/profile/me');
    return this.api.get<Profile>('/api/auth/profile/me').pipe(tap((p) => this.profile.set(p)));
  }

  /**
   * One shared profile fetch for the shell and the screens inside it. Sets status so the shell can
   * hold a neutral loading state instead of guessing the role from a profile that has not arrived.
   */
  ensureLoaded(): Observable<Profile> {
    const current = this.profile();
    console.debug('[profile-ensure]', JSON.stringify({ hasProfile: !!current, status: this.status(), inFlight: !!this.inFlight }));
    if (this.status() === 'ready' && current) return of(current);
    if (this.inFlight) return this.inFlight;
    this.status.set('loading');
    const request$ = this.load().pipe(
      tap({
        // The in-flight marker is cleared when the request settles, not on unsubscribe: a caller that
        // takes one value and unsubscribes would otherwise clear it while the request was still open,
        // and the next caller would start a second identical read.
        next: () => {
          this.status.set('ready');
          this.inFlight = null;
        },
        error: () => {
          this.status.set('error');
          this.inFlight = null;
        },
      }),
      shareReplay({ bufferSize: 1, refCount: false }),
    );
    this.inFlight = request$;
    return request$;
  }

  /** The role is known once the profile has answered, whether it answered with a profile or an error. */
  readonly roleKnown = () => this.status() === 'ready' || this.status() === 'error';

  update(name: string, phone: string): Observable<Profile> {
    return this.api.put<Profile>('/api/auth/profile/me', { name, phone }).pipe(
      tap((p) => this.profile.set(p)),
    );
  }

  setLanguage(language: string): Observable<Profile> {
    return this.api.put<Profile>('/api/auth/profile/me/language', { language }).pipe(
      tap((p) => this.profile.set(p)),
    );
  }

  uploadAvatar(file: File): Observable<Profile> {
    const form = new FormData();
    form.append('file', file);
    return this.api.postForm<Profile>('/api/auth/profile/me/avatar', form).pipe(
      tap((p) => this.profile.set(p)),
    );
  }

  avatarUrl(userId: string): string {
    return `${environment.gatewayUrl}/api/auth/profile/avatar/${userId}`;
  }
}
