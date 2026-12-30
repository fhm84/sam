import { EventTypes, OidcSecurityService, PublicEventsService } from 'angular-auth-oidc-client';
import { filter, take } from 'rxjs';
import { showStartFailure } from '../start-failure';
import { detectLocale } from '../translation.service';

/**
 * Sends the user to the login provider. The library only reports an event when the provider
 * doesn't answer, and the user would be left with an empty page: show the start failure instead.
 * Listens for this login only. The same event also reports a failed background token refresh,
 * which must not take the page, and unsaved input, away.
 */
export function startLogin(oidc: OidcSecurityService, events: PublicEventsService): void {
  let started = false; // the library replays its last event, which may be such a refresh
  events
    .registerForEvents()
    .pipe(
      filter((event) => started && event.type === EventTypes.ConfigLoadingFailed),
      take(1),
    )
    .subscribe(() => showStartFailure(detectLocale()));
  started = true;
  oidc.authorize();
}
