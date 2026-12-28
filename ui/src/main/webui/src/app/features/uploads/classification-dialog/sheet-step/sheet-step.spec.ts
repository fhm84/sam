import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';

import { SheetsApiService } from '../../../../core/api/sheets-api.service';
import { TranslationService } from '../../../../core/translation.service';
import { emptyChoices } from '../classification-form';
import { SheetStep } from './sheet-step';

describe('SheetStep', () => {
  it('lists the pieces found, and a click chooses one', () => {
    TestBed.configureTestingModule({
      imports: [SheetStep],
      providers: [
        provideNoopAnimations(),
        { provide: SheetsApiService, useValue: {} },
        { provide: TranslationService, useValue: { t: (k: string, p?: { name: string }) => p?.name ?? k, version: () => 0 } },
      ],
    });
    const fixture = TestBed.createComponent(SheetStep);
    fixture.componentRef.setInput('value', emptyChoices().sheet);
    fixture.detectChanges();
    const rows = (): HTMLButtonElement[] => [...fixture.nativeElement.querySelectorAll('[data-testid="sheet-candidates"] button')];
    expect(rows()).toHaveLength(0);

    fixture.componentRef.setInput('candidates', [
      { id: 's1', title: 'March', composer: 'Komzák', arranger: 'Mosch', score: 1 },
      { id: 's2', title: 'Marches', score: 0.62 },
    ]);
    fixture.detectChanges();
    expect(rows()[0].textContent).toContain('Komzák · Mosch');
    expect(rows()[1].textContent).toContain('62%');

    rows()[1].click();
    fixture.detectChanges();
    expect(fixture.componentInstance.value()).toMatchObject({ mode: 'existing', existing: { id: 's2', title: 'Marches' } });
    expect(rows().map((r) => r.getAttribute('aria-pressed'))).toEqual(['false', 'true']);
  });
});
