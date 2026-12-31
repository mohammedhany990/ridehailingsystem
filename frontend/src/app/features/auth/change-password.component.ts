import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { I18nService } from '../../core/i18n.service';
import { TPipe } from '../../shared/t.pipe';
import { AUTH_STYLES } from './auth.styles';

@Component({
  selector: 'app-change-password',
  standalone: true,
  imports: [ReactiveFormsModule, TPipe],
  template: `
    <div class="auth-wrap">
      <div class="card" data-testid="change-password-card">
        <h1 class="logo">{{ 'app.name' | t }}</h1>
        <p class="subtitle">{{ 'pwd.title' | t }}</p>
        <p class="hint">{{ 'pwd.hint' | t }}</p>
        <form [formGroup]="form" (ngSubmit)="submit()">
          <label class="field">
            <span>{{ 'pwd.current' | t }}</span>
            <input id="current" type="password" formControlName="current" autocomplete="current-password" />
          </label>
          <label class="field">
            <span>{{ 'pwd.new' | t }}</span>
            <input id="next" type="password" formControlName="next" autocomplete="new-password" />
          </label>
          @if (error()) {
            <p class="error" data-testid="change-password-error">{{ error() }}</p>
          }
          <button class="submit" type="submit" [disabled]="form.invalid || loading()" data-testid="change-password-submit">
            {{ loading() ? ('common.loading' | t) : ('pwd.submit' | t) }}
          </button>
        </form>
      </div>
    </div>
  `,
  styles: [AUTH_STYLES + `
    .field { display: flex; flex-direction: column; gap: 6px; margin-bottom: 14px; }
    .field span { font-size: 12.5px; color: var(--text-dim); font-weight: 600; }
    input {
      background: var(--bg); border: 1px solid var(--field-line); border-radius: var(--radius-sm);
      padding: 12px 14px; font-size: 14.5px; color: var(--text); width: 100%;
    }
    .submit { width: 100%; margin-top: 6px; border-radius: var(--radius-sm); border: none; padding: 13px; background: var(--brand); color: #fff; font-weight: 700; font-size: 14.5px; }
    .submit:disabled { opacity: 0.6; }
    .hint { color: var(--text-dim); font-size: 13px; margin: 0 0 18px; }
    .error { color: var(--danger); font-size: 13px; margin: 0 0 12px; }
  `],
})
export class ChangePasswordComponent {
  private auth = inject(AuthService);
  private router = inject(Router);
  private i18n = inject(I18nService);
  private fb = inject(FormBuilder);

  readonly loading = signal(false);
  readonly error = signal('');
  readonly form = this.fb.nonNullable.group({
    current: ['', [Validators.required]],
    next: ['', [Validators.required, Validators.minLength(8)]],
  });

  submit(): void {
    if (this.form.invalid || this.loading()) return;
    this.loading.set(true);
    this.error.set('');
    const { current, next } = this.form.getRawValue();
    this.auth.changePassword(current, next).subscribe({
      next: () => {
        this.loading.set(false);
        this.router.navigateByUrl('/');
      },
      error: (err) => {
        this.loading.set(false);
        // A 401 here is the change being refused (the current password did not match, or the link
        // has expired), not a dead session: the screen says so instead of "your session expired".
        const status = (err as { status?: number } | null)?.status;
        this.error.set(status === 401 ? this.i18n.t('pwd.failed') : this.i18n.api(err, 'pwd.failed'));
      },
    });
  }
}
