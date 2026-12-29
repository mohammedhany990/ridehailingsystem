import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { TPipe } from '../../shared/t.pipe';
import { I18nService } from '../../core/i18n.service';
import { AUTH_STYLES } from './auth.styles';

@Component({
  selector: 'app-reset',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, TPipe],
  template: `
    <div class="auth-wrap">
      <div class="glow a"></div><div class="glow b"></div>
      <div class="card">
        <h1 class="logo">Ry<span>d</span>e</h1>
        <p class="subtitle">{{ 'auth.resetTitle' | t }}</p>
        @if (error()) {
          <div class="error-banner" role="alert">{{ error() }}</div>
        }
        @if (done()) {
          <p class="alt" role="status">{{ 'auth.resetDone' | t }}</p>
          <p class="alt"><a routerLink="/login">{{ 'auth.backToLogin' | t }}</a></p>
        } @else {
          <p class="lead">{{ 'auth.resetHint' | t }} · {{ email }}</p>
          <form [formGroup]="form" (ngSubmit)="submit()">
            <div class="field">
              <label for="otp">{{ 'auth.otp' | t }}</label>
              <input id="otp" class="otp-input" formControlName="otp" inputmode="numeric" maxlength="6" autocomplete="one-time-code" dir="ltr" />
            </div>
            <div class="field">
              <label for="newPassword">{{ 'auth.newPassword' | t }}</label>
              <input id="newPassword" type="password" formControlName="newPassword" autocomplete="new-password" />
            </div>
            <button class="submit" type="submit" [disabled]="form.invalid || loading()">
              {{ loading() ? ('common.loading' | t) + '…' : ('auth.reset' | t) }}
            </button>
          </form>
          @if (info()) {
            <p class="alt" role="status">{{ info() | t }}</p>
          }
          <p class="alt">
            @if (cooldown() > 0) {
              <span class="resend-wait" aria-live="polite">{{ 'auth.resendIn' | t }} {{ cooldown() }}{{ 's' }}</span>
            } @else {
              <a href="javascript:void(0)" (click)="resend()">{{ 'auth.resend' | t }}</a>
            }
          </p>
        }
      </div>
    </div>
  `,
  styles: [AUTH_STYLES, `
    .lead { color: var(--text-dim); font-size: 13px; line-height: 1.5; margin: -14px 0 20px; }
    .resend-wait { color: var(--text-dim); }
  `],
})
export class ResetComponent implements OnInit, OnDestroy {
  private fb = inject(FormBuilder);
  private auth = inject(AuthService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private i18n = inject(I18nService);

  email = '';
  readonly loading = signal(false);
  readonly error = signal('');
  readonly info = signal('');
  readonly done = signal(false);
  readonly cooldown = signal(0);
  private timer?: ReturnType<typeof setInterval>;
  private redirect?: ReturnType<typeof setTimeout>;
  private static readonly RESEND_SECONDS = 60;

  form = this.fb.nonNullable.group({
    otp: ['', [Validators.required, Validators.pattern(/^[0-9]{6}$/)]],
    newPassword: ['', [Validators.required, Validators.minLength(8)]],
  });

  ngOnInit(): void {
    this.email = this.route.snapshot.queryParamMap.get('email') ?? '';
    if (!this.email) {
      this.router.navigateByUrl('/forgot-password');
      return;
    }
    this.startCooldown();
  }

  ngOnDestroy(): void {
    clearInterval(this.timer);
    clearTimeout(this.redirect);
  }

  private startCooldown(): void {
    clearInterval(this.timer);
    this.cooldown.set(ResetComponent.RESEND_SECONDS);
    this.timer = setInterval(() => {
      const next = this.cooldown() - 1;
      this.cooldown.set(Math.max(0, next));
      if (next <= 0) clearInterval(this.timer);
    }, 1000);
  }

  submit(): void {
    if (this.form.invalid || this.loading() || this.done()) return;
    this.loading.set(true);
    this.error.set('');
    this.info.set('');
    const { otp, newPassword } = this.form.getRawValue();
    this.auth.resetPassword(this.email, otp, newPassword).subscribe({
      next: () => {
        this.loading.set(false);
        this.done.set(true);
        this.form.disable();
        clearInterval(this.timer);
        this.redirect = setTimeout(() => this.router.navigateByUrl('/login'), 2000);
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(this.i18n.api(err, 'auth.resetFailed'));
      },
    });
  }

  resend(): void {
    if (this.cooldown() > 0 || this.done()) return;
    this.info.set('');
    this.error.set('');
    this.auth.forgotPassword(this.email).subscribe({
      next: () => {
        this.info.set('auth.codeSent');
        this.startCooldown();
      },
      error: (err) => {
        if (err?.status === 429) this.startCooldown();
        this.error.set(this.i18n.api(err, 'auth.resendFailed'));
      },
    });
  }
}
