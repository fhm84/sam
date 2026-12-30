import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { OidcSecurityService, PublicEventsService } from 'angular-auth-oidc-client';
import { map, take } from 'rxjs';
import { startLogin } from './start-login';

/**
 * Where to go after the Keycloak login redirect. Tokens live in sessionStorage, so a new tab
 * starts unauthenticated and has to log in (silently, via the Keycloak SSO session); the login
 * returns to the app root, so the originally requested URL is remembered here — same tab, same
 * origin, so it survives the redirect.
 */
export const POST_LOGIN_URL_KEY = 'sam.postLoginUrl';

export const authGuard: CanActivateFn = (_route, state) => {
  const oidc = inject(OidcSecurityService);
  const events = inject(PublicEventsService);
  const router = inject(Router);

  return oidc.isAuthenticated$.pipe(
    take(1),
    map((result) => {
      if (result.isAuthenticated) {
        const target = readAndClear(POST_LOGIN_URL_KEY);
        return target && target !== state.url ? router.parseUrl(target) : true;
      }
      rememberPostLoginUrl(state.url);
      startLogin(oidc, events);
      return false;
    }),
  );
};

function readAndClear(key: string): string | null {
  try {
    const value = sessionStorage.getItem(key);
    sessionStorage.removeItem(key);
    // Only ever navigate within the app
    return value && value.startsWith('/') && !value.startsWith('//') ? value : null;
  } catch {
    return null;
  }
}

/** Remembers where to go after the login redirect, which itself ends on the app root. */
export function rememberPostLoginUrl(url: string): void {
  try {
    if (url && url !== '/') {
      sessionStorage.setItem(POST_LOGIN_URL_KEY, url);
    }
  } catch {
    // Storage unavailable (e.g. blocked): the login still works, it just lands on the home page
  }
}
