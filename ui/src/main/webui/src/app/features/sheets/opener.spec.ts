import { Location } from '@angular/common';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { MessageService } from '@openng/optimus-ui/api';
import { of } from 'rxjs';

import { SheetsApiService } from '../../core/api';
import { provideAuthStub } from '../../core/auth/auth.testing';
import { MyAccessService } from '../../core/auth/my-access.service';
import { TranslationService } from '../../core/translation.service';
import { OPENED_IN_APP } from './opener';
import { SheetDetailPage } from './sheet-detail-page';
import { SheetFormPage } from './sheet-form-page';

@Component({ template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class ListStub {}

/** Where the form and a sheet's page lead to when they are left. */
describe('leaving a sheet page', () => {
  let router: Router;
  let location: Location;
  let harness: RouterTestingHarness;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        provideAuthStub(),
        MessageService,
        provideRouter([
          { path: 'sheets', component: ListStub },
          { path: 'sheets/new', component: SheetFormPage },
          { path: 'sheets/:id', component: SheetDetailPage },
          { path: 'sheets/:id/edit', component: SheetFormPage },
        ]),
        { provide: SheetsApiService, useValue: { load: (id: string) => of({ id, title: 'March' }) } },
        { provide: MyAccessService, useValue: { showsFullExport: () => false } },
        { provide: TranslationService, useValue: { t: (k: string) => k } },
      ],
    })
      .overrideComponent(SheetFormPage, { set: { imports: [], template: '' } })
      .overrideComponent(SheetDetailPage, { set: { imports: [], template: '' } });
    router = TestBed.inject(Router);
    location = TestBed.inject(Location);
    router.setUpLocationChangeListener(); // the harness leaves it out, and with it going back
    harness = await RouterTestingHarness.create('/sheets?q=marsch&sheet=s1');
  });

  const page = () => {
    harness.detectChanges(); // runs the page's ngOnInit after a navigation
    return harness.routeDebugElement!.componentInstance as any;
  };
  /** Going back in history takes a moment, so wait for the address (and for its page to be there). */
  const expectAddress = async (path: string) => {
    await vi.waitFor(() => expect(location.path()).toBe(path));
    await vi.waitFor(() => expect(router.url).toBe(path));
  };

  it.each([
    ['saving', () => page().onSaved({ id: 's1' })],
    ['cancelling', () => page().onCancelled()],
  ])('%s an edit goes back to the list as it was', async (_, leave) => {
    await router.navigate(['/sheets', 's1', 'edit'], { state: OPENED_IN_APP });
    leave();
    await expectAddress('/sheets?q=marsch&sheet=s1');
  });

  it('leads through the sheet page back to the list', async () => {
    await router.navigate(['/sheets', 's1'], { state: OPENED_IN_APP });
    page().onEdit({ id: 's1' });
    await expectAddress('/sheets/s1/edit');

    page().onCancelled();
    await expectAddress('/sheets/s1');

    page().goBack();
    await expectAddress('/sheets?q=marsch&sheet=s1');
  });

  it('goes to the sheet, or the list, when opened by a link', async () => {
    await router.navigateByUrl('/sheets/s1/edit');
    page().onCancelled();
    await expectAddress('/sheets/s1');

    page().goBack();
    await expectAddress('/sheets');
  });

  it("puts a new sheet's page in the form's place and asks for the enrichment once", async () => {
    await router.navigate(['/sheets/new'], { state: OPENED_IN_APP });
    page().onSaved({ id: 's2' });
    await vi.waitFor(() => expect(router.url).toContain('/sheets/s2'));
    expect(page().autoEnrich()).toBe(true);
    await expectAddress('/sheets/s2');

    page().goBack();
    await expectAddress('/sheets?q=marsch&sheet=s1');
  });
});
