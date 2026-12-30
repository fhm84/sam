import { EventTypes, OidcClientNotification, OidcSecurityService, PublicEventsService } from 'angular-auth-oidc-client';
import { ReplaySubject } from 'rxjs';
import { vi } from 'vitest';
import { startLogin } from './start-login';

describe('startLogin', () => {
  let events: ReplaySubject<OidcClientNotification<unknown>>;
  let root: HTMLElement;
  const authorize = vi.fn();

  const fire = (type: EventTypes) => events.next({ type, value: null });
  const start = () =>
    startLogin(
      { authorize } as unknown as OidcSecurityService,
      { registerForEvents: () => events } as unknown as PublicEventsService,
    );
  const failureShown = () => root.querySelector('.start-failure') !== null;

  beforeEach(() => {
    authorize.mockReset();
    events = new ReplaySubject(1);
    root = document.createElement('app-root');
    document.body.append(root);
  });

  afterEach(() => root.remove());

  it('goes to the login provider', () => {
    start();

    expect(authorize).toHaveBeenCalledOnce();
    expect(failureShown()).toBe(false);
  });

  it('says so when the login provider does not answer', () => {
    start();
    fire(EventTypes.CheckingAuth);
    expect(failureShown()).toBe(false);

    fire(EventTypes.ConfigLoadingFailed);

    expect(failureShown()).toBe(true);
  });

  it('leaves the page alone for a failure from before this login', () => {
    fire(EventTypes.ConfigLoadingFailed);

    start();

    expect(authorize).toHaveBeenCalledOnce();
    expect(failureShown()).toBe(false);
  });
});
