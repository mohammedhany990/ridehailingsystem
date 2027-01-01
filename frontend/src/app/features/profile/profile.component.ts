import { Component, OnInit, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { ProfileService } from '../../core/profile.service';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { LDatePipe } from '../../shared/ldate.pipe';
import { TPipe } from '../../shared/t.pipe';
import { I18nService } from '../../core/i18n.service';

@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [ReactiveFormsModule, DecimalPipe, TPipe, LDatePipe],
  template: `
    <div class="page">
      <h1>{{ 'profile.title' | t }}</h1>

      <div class="avatar-block">
        <div class="avatar" (click)="fileInput.click()" role="button" tabindex="0" (keydown.enter)="fileInput.click()">
          @if (avatarSrc()) {
            <img [src]="avatarSrc()" [attr.alt]="'aria.profilePhoto' | t" />
          } @else {
            <span class="initials">{{ initials() }}</span>
          }
          <span class="edit-badge">✎</span>
        </div>
        <input #fileInput type="file" accept="image/jpeg,image/png,image/webp" hidden (change)="onFile($event)" />
        <button type="button" class="link" (click)="fileInput.click()">{{ 'profile.changePhoto' | t }}</button>
        @if (avatarError()) {
          <p class="error">{{ avatarError() }}</p>
        }
      </div>

      @if (loadError()) {
        <p class="load-error" role="alert" data-testid="profile-load-error">
          {{ loadError() }}
          <button type="button" class="retry" (click)="reload()">{{ 'common.retry' | t }}</button>
        </p>
      }

      <div class="stats">
        <div class="stat">
          @if (ratingCount() > 0) {
            <strong>{{ ratingAverage() | number: '1.1-1' }}</strong>
            <span>{{ 'profile.rating' | t }}</span>
          } @else {
            <strong class="none">{{ 'profile.noRating' | t }}</strong>
          }
        </div>
        <div class="stat">
          <strong>{{ profile()?.createdAt | ldate: 'monthYear' }}</strong>
          <span>{{ 'profile.member' | t }}</span>
        </div>
      </div>

      <form [formGroup]="form" (ngSubmit)="save()" class="form">
        <label>{{ 'auth.name' | t }}</label>
        <input formControlName="name" />
        <label>{{ 'auth.phone' | t }}</label>
        <input formControlName="phone" inputmode="tel" dir="ltr" data-testid="profile-phone" />
        <label>{{ 'auth.email' | t }}</label>
        <input [value]="profile()?.email" disabled dir="ltr" data-testid="profile-email" />
        <button class="save" type="submit" [disabled]="form.invalid || saving()">
          {{ saving() ? ('common.loading' | t) + '…' : ('profile.save' | t) }}
        </button>
        @if (saved()) {
          <p class="saved">{{ 'profile.saved' | t }}</p>
        }
      </form>

      <button type="button" class="logout" (click)="logout()">{{ 'nav.logout' | t }}</button>
    </div>
  `,
  styles: `
    .page {
      padding: calc(env(safe-area-inset-top, 0px) + 76px) 20px 110px;
      max-width: 480px; margin: 0 auto; animation: fade-up var(--dur-med) var(--ease-out);
    }
    h1 { font-size: 24px; letter-spacing: -0.02em; margin: 0 0 20px; }
    .avatar-block { display: flex; flex-direction: column; align-items: center; gap: 8px; margin-bottom: 22px; }
    .avatar {
      width: 108px; height: 108px; border-radius: 50%; overflow: hidden; position: relative;
      background: var(--brand-soft); display: grid; place-items: center; cursor: pointer;
      border: 2px solid var(--line); transition: transform var(--dur-fast) var(--ease-spring);
    }
    .avatar:hover { transform: scale(1.03); }
    .avatar img { width: 100%; height: 100%; object-fit: cover; }
    .initials { font-size: 36px; font-weight: 800; color: var(--brand-strong); }
    .edit-badge {
      position: absolute; bottom: 4px; inset-inline-end: 4px; width: 30px; height: 30px;
      border-radius: 50%; background: var(--brand); color: #fff; display: grid; place-items: center;
      font-size: 13px; border: 2px solid var(--bg-elev);
    }
    .link { display: inline-flex; align-items: center; min-height: 36px; padding: 6px 10px; background: none; border: none; color: var(--brand-strong); font-weight: 600; font-size: 13.5px; }
    .load-error {
      margin: 0 0 16px; padding: 10px 12px; border-radius: var(--radius-md);
      border: 1px solid var(--danger); background: var(--danger-soft); color: var(--text); font-size: 13px;
      display: flex; align-items: center; justify-content: space-between; gap: 10px;
    }
    .load-error .retry {
      border: 1px solid var(--danger); background: transparent; color: var(--text);
      border-radius: var(--radius-sm); padding: 6px 10px; font-size: 12.5px; font-weight: 700; cursor: pointer;
    }
    .error { color: var(--danger); font-size: 12.5px; margin: 0; }
    .stats { display: flex; gap: 10px; margin-bottom: 22px; }
    .stat {
      flex: 1; background: var(--bg-card); border: 1px solid var(--line);
      border-radius: var(--radius-md); padding: 14px; text-align: center;
    }
    .stat strong { display: block; font-size: 19px; letter-spacing: -0.01em; }
    .stat strong.none { font-size: 14px; font-weight: 700; color: var(--text-dim); }
    .stat span { font-size: 12px; color: var(--text-faint); }
    .form { display: flex; flex-direction: column; }
    label { font-size: 12.5px; font-weight: 600; color: var(--text-dim); margin: 12px 0 6px 2px; }
    input {
      padding: 13px 15px; border-radius: var(--radius-md);
      background: var(--bg-card); border: 1px solid var(--field-line); color: var(--text);
    }
    input:focus { outline: none; border-color: var(--brand); box-shadow: var(--ring); }
    input:disabled { opacity: 0.5; }
    .save {
      margin-top: 20px; padding: 14px; border: none; border-radius: var(--radius-md);
      background: linear-gradient(135deg, var(--brand), var(--brand-deep));
      color: #fff; font-weight: 700; box-shadow: 0 10px 26px color-mix(in srgb, var(--brand) 35%, transparent);
      transition: transform var(--dur-fast) var(--ease-spring);
    }
    .save:active:not(:disabled) { transform: scale(0.98); }
    .save:disabled { opacity: 0.55; }
    .saved { color: var(--accent); text-align: center; font-weight: 600; margin: 10px 0 0; }
    .logout {
      width: 100%; margin-top: 26px; padding: 13px; border-radius: var(--radius-md);
      border: 1px solid var(--danger-soft); background: var(--danger-soft); color: var(--danger); font-weight: 700;
    }
  `,
})
export class ProfileComponent implements OnInit {
  private profileService = inject(ProfileService);
  private api = inject(ApiService);
  private auth = inject(AuthService);
  private router = inject(Router);
  private fb = inject(FormBuilder);
  private i18n = inject(I18nService);

  readonly profile = this.profileService.profile;
  readonly avatarSrc = signal<string | null>(null);
  readonly avatarError = signal('');
  readonly saving = signal(false);
  readonly loadError = signal('');
  readonly saved = signal(false);
  readonly ratingAverage = signal(0);
  readonly ratingCount = signal(0);

  form = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.minLength(2)]],
    phone: ['', [Validators.pattern(/^\+?[0-9]{7,15}$/)]],
  });

  initials(): string {
    const name = this.profile()?.name ?? '';
    return name.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  }

  ngOnInit(): void {
    this.load();
  }

  /** Reloads the profile and the rating summary. A failure is shown, never swallowed. */
  reload(): void {
    this.loadError.set('');
    this.load();
  }

  private load(): void {
    // ensureLoaded shares the shell's fetch, so opening the page does not fire a second identical
    // /api/auth/profile/me beside the one the layout already made.
    this.profileService.ensureLoaded().subscribe({
      next: (p) => {
        this.form.patchValue({ name: p.name, phone: p.phone ?? '' });
        if (p.avatarUrl) this.bustCache();
      },
      // The reason is named on the screen: a 401, a 403 and a 429 are different problems, and a
      // silent empty form told the user nothing about any of them.
      error: (err) => this.loadError.set(this.i18n.api(err, 'profile.loadFailed')),
    });
    const userId = this.auth.currentUserId();
    const role = this.auth.currentRole();
    if (userId && role) {
      this.api.get<{ averageScore: number; totalRatings: number }>(`/api/ratings/summary/${userId}`, { type: role })
        .subscribe({
          next: (summary) => {
            this.ratingAverage.set(summary.averageScore);
            this.ratingCount.set(summary.totalRatings);
          },
          error: () => {},
        });
    }
  }

  private bustCache(): void {
    const p = this.profile();
    if (p) this.avatarSrc.set(`${this.profileService.avatarUrl(p.id)}?t=${Date.now()}`);
  }

  onFile(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    this.avatarError.set('');
    if (file.size > 5 * 1024 * 1024) {
      this.avatarError.set(this.i18n.t('profile.photoTooBig'));
      return;
    }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      this.avatarError.set(this.i18n.t('profile.photoType'));
      return;
    }
    this.profileService.uploadAvatar(file).subscribe({
      next: () => this.bustCache(),
      error: (err) => this.avatarError.set(this.i18n.api(err, 'profile.uploadFailed')),
    });
    input.value = '';
  }

  save(): void {
    if (this.form.invalid || this.saving()) return;
    this.saving.set(true);
    this.saved.set(false);
    const { name, phone } = this.form.getRawValue();
    this.profileService.update(name, phone).subscribe({
      next: () => {
        this.saving.set(false);
        this.saved.set(true);
        setTimeout(() => this.saved.set(false), 2500);
      },
      error: () => this.saving.set(false),
    });
  }

  logout(): void {
    this.auth.logout();
    this.router.navigateByUrl('/login');
  }
}
