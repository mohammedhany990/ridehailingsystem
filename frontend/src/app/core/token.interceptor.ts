import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, switchMap, throwError } from 'rxjs';
import { AuthService } from './auth.service';

const PUBLIC_PATHS = [
  '/api/auth/register',
  '/api/auth/login',
  '/api/auth/verify-email',
  '/api/auth/resend-verification-otp',
  '/api/auth/forgot-password',
  '/api/auth/reset-password',
];

const REFRESH_PATH = '/api/auth/refresh';

// A 401 here is a form error to show on the screen, not a dead session: /api/auth/change-password
// carries its own short-lived token and answers 401 when the current password is wrong. Refreshing
// and logging out would hide the message and throw the user back to sign-in.
const NO_REFRESH_PATHS = ['/api/auth/change-password'];

export const tokenInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const isPublic = PUBLIC_PATHS.some((p) => req.url.includes(p)) || req.url.includes(REFRESH_PATH);
  // A request that brings its own Authorization keeps it. setHeaders overwrites, so without this
  // the session's access token replaced the password-change token and auth-service refused the call.
  const bringsOwnToken = req.headers.has('Authorization');
  const token = isPublic || bringsOwnToken ? null : auth.token();
  const authReq = token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req;
  const refreshable = !isPublic && !NO_REFRESH_PATHS.some((p) => req.url.includes(p));

  return next(authReq).pipe(
    catchError((error: unknown) => {
      if (!(error instanceof HttpErrorResponse) || error.status !== 401 || !refreshable) {
        return throwError(() => error);
      }
      return auth.refresh().pipe(
        switchMap(() => next(req.clone({ setHeaders: { Authorization: `Bearer ${auth.token()}` } }))),
        catchError(() => {
          auth.logout();
          void router.navigateByUrl('/login');
          return throwError(() => error);
        }),
      );
    }),
  );
};
