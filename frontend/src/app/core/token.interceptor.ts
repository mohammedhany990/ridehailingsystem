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

export const tokenInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const isPublic = PUBLIC_PATHS.some((p) => req.url.includes(p)) || req.url.includes(REFRESH_PATH);
  const token = isPublic ? null : auth.token();
  const authReq = token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req;

  return next(authReq).pipe(
    catchError((error: unknown) => {
      if (!(error instanceof HttpErrorResponse) || error.status !== 401 || isPublic) {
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
