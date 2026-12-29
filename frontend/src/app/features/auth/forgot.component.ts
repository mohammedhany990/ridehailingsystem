import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { TPipe } from '../../shared/t.pipe';
import { I18nService } from '../../core/i18n.service';
import { AUTH_STYLES } from './auth.styles';

@Component({
  selector: 'app-forgot',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, TPipe],
  template: `
    <div class="auth-wrap">
      <div class="glow a"></div><div class="glow b"></div>
      <div class="card">
        <h1 class="logo">Ry<span>d</span>e</h1>
        <p class="subtitle">{{ 'auth.forgotTitle' | t }}</p>
        @if (error()) {
          <div class="error-banner" role="alert">{{ error() }}</div>
        }
        <p class="lead">{{ 'auth.forgotHint' | t }}</p>
        <form [formGroup]="form" (ngSubmit)="submit()">
          <div class="field">
            <label for="email">{{ 'auth.email' | t }}</label>
            <input id="email" type="email" formControlName="email" autocomplete="email" dir="ltr" />
          </div>
          <button class="submit" type="submit" [disabled]="form.invalid || loading()">
            {{ loading() ? ('common.loading' | t) + '…' : ('auth.sendCode' | t) }}
          </button>
        </form>
        <p class="alt"><a routerLink="/login">{{ 'auth.backToLogin' | t }}</a></p>
      </div>
    </div>
  `,
  styles: [AUTH_STYLES, `
    .lead { color: var(--text-dim); font-size: 13px; line-height: 1.5; margin: -14px 0 20px; }
  `],
})
export class ForgotComponent {
  private fb = inject(FormBuilder);
  private auth = inject(AuthService);
  private router = inject(Router);
  protected i18n = inject(I18nService);

  readonly loading = signal(false);
  readonly error = signal('');

  form = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
  });

  submit(): void {
    if (this.form.invalid || this.loading()) return;
    this.loading.set(true);
    this.error.set('');
    const email = this.form.getRawValue().email.trim();
    this.auth.forgotPassword(email).subscribe({
      next: () => this.router.navigate(['/reset-password'], { queryParams: { email } }),
      error: (err) => {
        this.loading.set(false);
        this.error.set(this.i18n.api(err, 'auth.forgotFailed'));
      },
    });
  }
}
