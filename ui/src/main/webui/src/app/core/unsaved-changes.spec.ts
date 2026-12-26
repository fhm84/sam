import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Confirmation, ConfirmationService } from '@openng/optimus-ui/api';

import { LoginExpiryService } from './auth/login-expiry.service';
import { TranslationService } from './translation.service';
import { UnsavedChanges, unsavedChangesGuard, warnBeforeUnload } from './unsaved-changes';

const changed = signal(false);

@Component({ template: 'form' })
class FormPage implements UnsavedChanges {
  readonly hasUnsavedChanges = changed;
  constructor() {
    warnBeforeUnload(this);
  }
}

@Component({ template: 'list' })
class ListPage {}

describe('unsaved changes', () => {
  const confirm = vi.fn<(question: Confirmation) => void>();
  let harness: RouterTestingHarness;

  beforeEach(async () => {
    confirm.mockReset();
    changed.set(false);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'form', component: FormPage, canDeactivate: [unsavedChangesGuard] },
          { path: 'list', component: ListPage },
        ]),
        { provide: ConfirmationService, useValue: { confirm } },
        { provide: TranslationService, useValue: { t: (k: string) => k } },
      ],
    });
    harness = await RouterTestingHarness.create('/form');
  });

  const url = () => TestBed.inject(Router).url;
  const leave = () => TestBed.inject(Router).navigateByUrl('/list');
  const closeTab = () => {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented ? 'asks' : 'closes';
  };

  it('lets go of an unchanged form', async () => {
    expect(closeTab()).toBe('closes');
    await leave();
    expect(confirm).not.toHaveBeenCalled();
    expect(url()).toBe('/list');
  });

  it('asks before leaving, and stays or goes as answered', async () => {
    changed.set(true);
    let left = leave();
    await vi.waitFor(() => expect(confirm).toHaveBeenCalledOnce());
    confirm.mock.calls[0][0].reject!();
    expect(await left).toBe(false);
    expect(url()).toBe('/form');

    left = leave();
    await vi.waitFor(() => expect(confirm).toHaveBeenCalledTimes(2));
    confirm.mock.calls[1][0].accept!();
    expect(await left).toBe(true);
    expect(harness.routeNativeElement?.textContent).toBe('list');
  });

  it('has the browser ask when the tab is closed, but only on the form', async () => {
    changed.set(true);
    expect(closeTab()).toBe('asks');
    TestBed.inject(LoginExpiryService).report();
    expect(closeTab()).toBe('closes');
    TestBed.inject(LoginExpiryService).dismiss();

    changed.set(false);
    await leave();
    changed.set(true);
    expect(closeTab()).toBe('closes');
  });
});
