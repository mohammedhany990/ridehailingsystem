import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { TPipe } from '../../shared/t.pipe';
import { I18nService } from '../../core/i18n.service';
import { AUTH_STYLES } from './auth.styles';
import { GoogleButtonComponent } from './google-button/google-button.component';

@Component({
  selector: 'app-register',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, TPipe, GoogleButtonComponent],
  template: `
    <div class="auth-wrap">
      <div class="glow a"></div><div class="glow b"></div>
      <div class="card">
        <h1 class="logo">Ry<span>d</span>e</h1>
        <p class="subtitle">{{ 'auth.register' | t }}</p>
        @if (error()) {
          <div class="error-banner" role="alert">{{ error() }}</div>
        }
        <form [formGroup]="form" (ngSubmit)="submit()">
          <div class="role-switch" role="radiogroup" [attr.aria-label]="'aria.accountType' | t">
            <button type="button" role="radio" [attr.aria-checked]="role() === 'RIDER'" [class.on]="role() === 'RIDER'" (click)="role.set('RIDER')">{{ 'auth.roleRider' | t }}</button>
            <button type="button" role="radio" [attr.aria-checked]="role() === 'DRIVER'" [class.on]="role() === 'DRIVER'" (click)="role.set('DRIVER')">{{ 'auth.roleDriver' | t }}</button>
          </div>
          <div class="field">
            <label for="name">{{ 'auth.name' | t }}</label>
            <input id="name" formControlName="name" autocomplete="name" />
          </div>
          <div class="field">
            <label for="email">{{ 'auth.email' | t }}</label>
            <input id="email" type="email" formControlName="email" autocomplete="email" dir="ltr" />
          </div>
          <div class="field">
            <label for="phone">{{ 'auth.phone' | t }}</label>
            <input id="phone" formControlName="phone" autocomplete="tel" inputmode="tel" dir="ltr" />
          </div>
          <div class="field">
            <label for="password">{{ 'auth.password' | t }}</label>
            <input id="password" type="password" formControlName="password" autocomplete="new-password" />
          </div>
          <button class="submit" type="submit" [disabled]="form.invalid || loading()">
            {{ loading() ? ('common.loading' | t) + '…' : ('auth.register' | t) }}
          </button>
        </form>
        <app-google-button (credential)="onGoogleCredential($event)" (failed)="error.set(i18n.t($event))"></app-google-button>
        <p class="alt">{{ 'auth.hasAccount' | t }} <a routerLink="/login">{{ 'auth.login' | t }}</a></p>
      </div>
    </div>
  `,
  styles: [AUTH_STYLES, `
    .role-switch { display: flex; gap: 6px; padding: 4px; border-radius: var(--radius-md); background: var(--bg); border: 1px solid var(--line); margin-bottom: 14px; }
    .role-switch button { flex: 1; padding: 10px; border: none; border-radius: var(--radius-sm); background: transparent; color: var(--text-dim); font-weight: 700; }
    .role-switch button.on { background: var(--brand-soft); color: var(--brand-strong); box-shadow: inset 0 0 0 1.5px var(--brand); }
  `],
})
export class RegisterComponent {
  private fb = inject(FormBuilder);
  private auth = inject(AuthService);
  private router = inject(Router);
  protected i18n = inject(I18nService);

  readonly loading = signal(false);
  readonly role = signal<'RIDER' | 'DRIVER'>('RIDER');
  readonly error = signal('');

  form = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.minLength(2)]],
    email: ['', [Validators.required, Validators.email]],
    phone: ['', [Validators.pattern(/^\+?[0-9]{7,15}$/)]],
    password: ['', [Validators.required, Validators.minLength(8)]],
  });

  submit(): void {
    if (this.form.invalid) return;
    this.loading.set(true);
    this.error.set('');
    const { name, email, phone, password } = this.form.getRawValue();
    this.auth.register(name, email, password, phone, this.role()).subscribe({
      next: () => this.router.navigate(['/verify'], { queryParams: { email } }),
      error: (err) => {
        this.loading.set(false);
        this.error.set(this.i18n.api(err, 'auth.registerFailed'));
      },
    });
  }

  onGoogleCredential(idToken: string): void {
    this.loading.set(true);
    this.error.set('');
    this.auth.loginWithGoogle(idToken).subscribe({
      next: () => this.router.navigateByUrl('/'),
      error: (err) => {
        this.loading.set(false);
        this.error.set(this.i18n.api(err, 'auth.googleFailed'));
      },
    });
  }
}
