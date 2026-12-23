import { NgClass } from '@angular/common';
import { Component, CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router, provideRouter } from '@angular/router';

import { Confirmation, ConfirmationService } from '@openng/optimus-ui/api';
import { ConfirmDialog } from '@openng/optimus-ui/confirmdialog';

import { AppLayout } from './app-layout';

@Component({ template: '' })
class Page {}

describe('AppLayout', () => {
  let confirmations: ConfirmationService;
  let requests: (Confirmation | null)[];

  beforeEach(async () => {
    await TestBed.overrideComponent(AppLayout, { set: { imports: [], template: '' } })
      .configureTestingModule({
        imports: [AppLayout],
        providers: [
          ConfirmationService,
          provideRouter([
            { path: 'persons', component: Page },
            { path: 'sheets', component: Page },
          ]),
        ],
      })
      .compileComponents();
    confirmations = TestBed.inject(ConfirmationService);
    requests = [];
    confirmations.requireConfirmation$.subscribe((c) => requests.push(c));
    TestBed.createComponent(AppLayout).detectChanges();
    await TestBed.inject(Router).navigateByUrl('/persons');
  });

  // The page that asked is destroyed on navigation; a "Yes" left open would do nothing
  it('closes a pending confirmation when the user navigates away', async () => {
    confirmations.confirm({ message: 'Delete?', accept: () => {} });
    expect(requests.at(-1)).not.toBeNull();

    await TestBed.inject(Router).navigateByUrl('/sheets');

    expect(requests.at(-1)).toBeNull();
  });
});

describe("AppLayout's confirm dialog", () => {
  async function ask(confirmation: Confirmation): Promise<HTMLElement> {
    // The layout's own template, with only the confirm dialog real
    await TestBed.overrideComponent(AppLayout, {
      set: { imports: [NgClass, ConfirmDialog], schemas: [CUSTOM_ELEMENTS_SCHEMA] },
    })
      .configureTestingModule({
        imports: [AppLayout],
        providers: [ConfirmationService, provideNoopAnimations(), provideRouter([])],
      })
      .compileComponents();
    const fixture = TestBed.createComponent(AppLayout);
    await fixture.whenStable();
    TestBed.inject(ConfirmationService).confirm(confirmation);
    await fixture.whenStable();
    return document.querySelector<HTMLElement>('.p-confirmdialog')!;
  }

  // Optimus writes the message to innerHTML; it holds names that users typed in
  it('shows markup in a name as text', async () => {
    const message = 'Delete "Band <b>One</b> <img src="x"> & <Co>"?';
    const dialog = await ask({ message });

    expect(dialog.querySelector('.p-confirmdialog-message')?.textContent).toBe(message);
    expect(dialog.querySelector('.p-confirmdialog-message')?.children.length).toBe(0);
  });

  it('shows the icon, and none when the confirmation has none', async () => {
    const dialog = await ask({ message: 'Delete?', icon: 'pi pi-exclamation-triangle' });
    expect(dialog.querySelector('i.p-confirmdialog-icon')?.classList).toContain('pi-exclamation-triangle');

    TestBed.resetTestingModule();
    const plain = await ask({ message: 'Delete?' });
    expect(plain.querySelector('.p-confirmdialog-icon')).toBeNull();
  });
});
