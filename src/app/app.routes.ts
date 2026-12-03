import { Component, inject } from '@angular/core';
import { CanActivateFn, Router, Routes } from '@angular/router';
import { LoginComponent } from './login/login.component';
import { AuthService } from './login/auth.service';
import { Mesas } from './mesas/mesas';
import { PaymentHistoryComponent } from './payment-history/payment-history.component';
import { Personal } from './personal/personal';
import { WelcomeComponent } from './welcome/welcome.component';

@Component({
  selector: 'app-route-placeholder',
  standalone: true,
  template: '',
})
class RoutePlaceholder {}

const requireStaff: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  return auth.isAuthenticated ? true : router.parseUrl('/');
};

const requireAdministrator: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  return auth.currentRole === 'administrador' ? true : router.parseUrl('/');
};

const welcomeGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  return auth.isAuthenticated ? router.parseUrl('/mesas') : true;
};

const loginGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  return auth.isAuthenticated ? router.parseUrl('/mesas') : true;
};

export const routes: Routes = [
  { path: '', component: WelcomeComponent, pathMatch: 'full', canActivate: [welcomeGuard] },
  { path: 'login', component: LoginComponent, canActivate: [loginGuard] },
  { path: 'menu', component: RoutePlaceholder },
  { path: 'cocina', component: RoutePlaceholder, canActivate: [requireStaff] },
  { path: 'pedidos', component: RoutePlaceholder, canActivate: [requireStaff] },
  { path: 'mesas', component: Mesas, canActivate: [requireStaff] },
  { path: 'personal', component: Personal, canActivate: [requireAdministrator] },
  {
    path: 'historial-pagos',
    component: PaymentHistoryComponent,
    canActivate: [requireStaff],
  },
  { path: 'payment-history', redirectTo: 'historial-pagos', pathMatch: 'full' },
  { path: '**', redirectTo: '' },
];
