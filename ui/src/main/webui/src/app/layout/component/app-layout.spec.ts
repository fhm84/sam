import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { Confirmation, ConfirmationService } from '@openng/optimus-ui/api';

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
