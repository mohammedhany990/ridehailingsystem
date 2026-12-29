import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';

export const authGuard: CanActivateFn = (route, state) => {
  const auth = inject(AuthService);
  if (auth.isAuthenticated()) return true;
  const forConsole = state.url.startsWith('/admin');
  return inject(Router).createUrlTree(['/login'], { queryParams: forConsole ? { console: '1' } : {} });
};

export const guestGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  if (!auth.isAuthenticated()) return true;
  return inject(Router).createUrlTree(['/']);
};

export const adminGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  if (!auth.isAuthenticated()) return inject(Router).createUrlTree(['/login'], { queryParams: { console: '1' } });
  if (auth.currentRole() === 'ADMIN') return true;
  return inject(Router).createUrlTree(['/']);
};
