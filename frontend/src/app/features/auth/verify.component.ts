import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from "@angular/router";
import { AuthService } from '../../core/auth.service';
import { TPipe } from '../../shared/t.pipe';
import { I18nService } from '../../core/i18n.service';
import { AUTH_STYLES } from './auth.styles';

@Component({
  selector: 'app-verify',
  standalone: true,
  imports: [ReactiveFormsModule, TPipe],
  template: `
    <div class="auth-wrap">
      <div class="glow a"></div><div class="glow b"></div>
      <div class="card">
        <h1 class="logo">Ry<span>d</span>e</h1>
        <p class="subtitle">{{ 'auth.verify' | t }} · {{ email }}</p>
        @if (error()) {
          <div class="error-banner" role="alert">{{ error() }}</div>
        }
        <form [formGroup]="form" (ngSubmit)="submit()">
          <div class="field">
            <label for="otp">{{ 'auth.otp' | t }}</label>
            <input id="otp" class="otp-input" formControlName="otp" inputmode="numeric" maxlength="6" autocomplete="one-time-code" dir="ltr" />
          </div>
          <button class="submit" type="submit" [disabled]="form.invalid || loading()">
            {{ loading() ? ('common.loading' | t) + '…' : ('auth.verify' | t) }}
          </button>
        </form>
        @if (info()) {
          <p class="alt" role="status">{{ info() | t }}</p>
        }
        <p class="alt">
          @if (cooldown() > 0) {
            <span id="resend-timer" class="resend-wait" aria-live="polite">{{ 'auth.resendIn' | t }} {{ cooldown() }}{{ 's' }}</span>
          } @else {
            <a id="resend-link" href="javascript:void(0)" (click)="resend()">{{ 'auth.resend' | t }}</a>
          }
        </p>
      </div>
    </div>
  `,
  styles: AUTH_STYLES,
})
export class VerifyComponent implements OnInit, OnDestroy {
  private fb = inject(FormBuilder);
  private auth = inject(AuthService);
  private router = inject(Router);
  private i18n = inject(I18nService);
  private route = inject(ActivatedRoute);

  email = '';
  readonly loading = signal(false);
  readonly error = signal('');
  readonly info = signal('');
  readonly cooldown = signal(0);
  private timer?: ReturnType<typeof setInterval>;
  private static readonly RESEND_SECONDS = 60; // matches auth-service OtpService resend limit

  form = this.fb.nonNullable.group({
    otp: ['', [Validators.required, Validators.pattern(/^[0-9]{6}$/)]],
  });

  ngOnInit(): void {
    this.email = this.route.snapshot.queryParamMap.get('email') ?? '';
    if (!this.email) this.router.navigateByUrl('/register');
    // A code was just emailed on registration, so the backend blocks another one for 60 s.
    this.startCooldown();
  }

  private startCooldown(): void {
    clearInterval(this.timer);
    this.cooldown.set(VerifyComponent.RESEND_SECONDS);
    this.timer = setInterval(() => {
      const next = this.cooldown() - 1;
      this.cooldown.set(Math.max(0, next));
      if (next <= 0) clearInterval(this.timer);
    }, 1000);
  }

  ngOnDestroy(): void {
    clearInterval(this.timer);
  }

  submit(): void {
    if (this.form.invalid) return;
    this.loading.set(true);
    this.error.set('');
    this.auth.verifyEmail(this.email, this.form.getRawValue().otp).subscribe({
      next: () => this.router.navigateByUrl('/login'),
      error: (err) => {
        this.loading.set(false);
        this.error.set(this.i18n.api(err, 'auth.verifyFailed'));
      },
    });
  }

  resend(): void {
    if (this.cooldown() > 0) return;
    this.info.set('');
    this.error.set('');
    this.auth.resendOtp(this.email).subscribe({
      next: () => { this.info.set('auth.codeSent'); this.startCooldown(); },
      error: (err) => {
        // 429 means the backend window is still open: restart the visible countdown.
        if (err?.status === 429) this.startCooldown();
        this.error.set(this.i18n.api(err, 'auth.resendFailed'));
      },
    });
  }
}
