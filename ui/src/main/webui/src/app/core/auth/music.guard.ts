import { inject } from '@angular/core';
import { CanMatchFn, Router } from '@angular/router';
import { map } from 'rxjs';
import { MyAccessService } from './my-access.service';

/**
 * Keeps users without any music access (no seat, not the whole archive) out of the music areas
 * and sends them home, where the page explains why. Runs below `authGuard`; the server returns
 * nothing to them anyway.
 */
export const musicGuard: CanMatchFn = () => {
  const myAccess = inject(MyAccessService);
  const router = inject(Router);
  return myAccess.load().pipe(map(() => !myAccess.noMusic() || router.parseUrl('/')));
};
