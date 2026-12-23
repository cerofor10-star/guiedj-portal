import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../auth.service';

export const authGuard: CanActivateFn = () =>
  inject(AuthService).isLoggedIn() ? true : inject(Router).createUrlTree(['/login']);

import { SeguridadService } from '../juridico/seguridad';

/** Solo quienes administran usuarios o delegan permisos. */
export const seguridadGuard: CanActivateFn = () => {
  const s = inject(SeguridadService);
  return s.secCan('administrar') || s.secCan('delegar') ? true : inject(Router).createUrlTree(['/casos']);
};

/** Solo el administrador jurídico. */
export const adminGuard: CanActivateFn = () => (inject(SeguridadService).rol() === 'admin' ? true : inject(Router).createUrlTree(['/casos']));
