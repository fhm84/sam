import { Injectable, signal } from '@angular/core';

/**
 * Whether the server has refused the login (401): its tokens expired or the provider ended them.
 * Set by the error interceptor, shown by `LoginExpiredDialog`. Holds no reference to the OIDC
 * library, so the interceptor can inject it for the library's own requests too.
 */
@Injectable({ providedIn: 'root' })
export class LoginExpiryService {
  private readonly _expired = signal(false);
  readonly expired = this._expired.asReadonly();

  report(): void {
    this._expired.set(true);
  }

  /** Closes the message, e.g. to copy unsaved input; the next refused request shows it again. */
  dismiss(): void {
    this._expired.set(false);
  }
}
