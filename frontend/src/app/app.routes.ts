import { Routes } from '@angular/router';
import { adminGuard, authGuard, guestGuard } from './core/auth.guard';

export const routes: Routes = [
  {
    path: 'login',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/login.component').then((m) => m.LoginComponent),
  },
  {
    path: 'register',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/register.component').then((m) => m.RegisterComponent),
  },
  {
    path: 'verify',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/verify.component').then((m) => m.VerifyComponent),
  },
  {
    path: 'forgot-password',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/forgot.component').then((m) => m.ForgotComponent),
  },
  {
    path: 'change-password',
    loadComponent: () => import('./features/auth/change-password.component').then((m) => m.ChangePasswordComponent),
  },
  {
    path: 'reset-password',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/reset.component').then((m) => m.ResetComponent),
  },
  {
    path: '',
    canActivate: [authGuard],
    loadComponent: () => import('./shared/shell/shell.component').then((m) => m.ShellComponent),
    children: [
      {
        path: '',
        loadComponent: () => import('./features/home/home.component').then((m) => m.HomeComponent),
      },
      {
        path: 'trips',
        loadComponent: () => import('./features/history/history.component').then((m) => m.HistoryComponent),
      },
      {
        path: 'trips/:id/replay',
        loadComponent: () => import('./features/history/replay.component').then((m) => m.ReplayComponent),
      },
      {
        path: 'profile',
        loadComponent: () => import('./features/profile/profile.component').then((m) => m.ProfileComponent),
      },
      {
        path: 'earnings',
        loadComponent: () => import('./features/earnings/earnings.component').then((m) => m.EarningsComponent),
      },
      {
        path: 'admin',
        canActivate: [adminGuard],
        loadComponent: () => import('./features/admin/admin-layout.component').then((m) => m.AdminLayoutComponent),
        children: [
          {
            path: '',
            loadComponent: () => import('./features/admin/admin.component').then((m) => m.AdminComponent),
          },
          {
            path: 'rides',
            loadComponent: () => import('./features/admin/admin-rides.component').then((m) => m.AdminRidesComponent),
          },
          {
            path: 'rides/:id',
            loadComponent: () => import('./features/admin/admin-ride-detail.component').then((m) => m.AdminRideDetailComponent),
          },
          {
            path: 'drivers',
            data: { role: 'DRIVER' },
            loadComponent: () => import('./features/admin/admin-accounts.component').then((m) => m.AdminAccountsComponent),
          },
          {
            path: 'riders',
            data: { role: 'RIDER' },
            loadComponent: () => import('./features/admin/admin-accounts.component').then((m) => m.AdminAccountsComponent),
          },
          {
            path: 'drivers/:userId',
            data: { role: 'DRIVER' },
            loadComponent: () => import('./features/admin/admin-account-detail.component').then((m) => m.AdminAccountDetailComponent),
          },
          {
            path: 'riders/:userId',
            data: { role: 'RIDER' },
            loadComponent: () => import('./features/admin/admin-account-detail.component').then((m) => m.AdminAccountDetailComponent),
          },
          {
            path: 'money',
            loadComponent: () => import('./features/admin/admin-money.component').then((m) => m.AdminMoneyComponent),
          },
          {
            path: 'complaints',
            loadComponent: () => import('./features/admin/admin-complaints.component').then((m) => m.AdminComplaintsComponent),
          },
          {
            path: 'audit',
            loadComponent: () => import('./features/admin/admin-audit.component').then((m) => m.AdminAuditComponent),
          },
        ],
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
