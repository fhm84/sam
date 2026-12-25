import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';

import { InstrumentationForm } from './instrumentation-form';
import { InstrumentationsApiService } from '../../core/api';
import { InstrumentsApiService } from '../../core/api/instruments-api.service';
import { TranslationService } from '../../core/translation.service';
import { Instrumentation } from '../../model/datamodels';

describe('InstrumentationForm', () => {
  const horn = { id: 'horn', name: 'Horn', transposition: 'F' };
  const part = { id: 'p1', instrument: horn, partLabel: '1.' } as Instrumentation;
  const api = { create: vi.fn(), update: vi.fn() };
  let fixture: ComponentFixture<InstrumentationForm>;
  let form: InstrumentationForm;
  let added: Instrumentation[];
  let saved: number;

  function render(instrumentation: Instrumentation | null = null): void {
    TestBed.configureTestingModule({
      providers: [
        { provide: InstrumentationsApiService, useValue: api },
        { provide: InstrumentsApiService, useValue: { find: () => of({ data: [horn], totalCount: 1 }) } },
        { provide: TranslationService, useValue: { t: (k: string) => k, version: () => 0 } },
      ],
    });
    fixture = TestBed.createComponent(InstrumentationForm);
    fixture.componentRef.setInput('sheetId', 's1');
    fixture.componentRef.setInput('instrumentation', instrumentation);
    form = fixture.componentInstance;
    added = [];
    saved = 0;
    form.added.subscribe((p) => added.push(p));
    form.saved.subscribe(() => saved++);
    fixture.detectChanges();
  }

  const addAnother = () =>
    fixture.nativeElement.querySelector('[data-testid=btn-save-and-add-another] button') as HTMLButtonElement;
  const labels = () => fixture.nativeElement.textContent as string;
  const fillIn = () => {
    form.form.patchValue({
      instrumentId: 'horn',
      partLabel: '1.',
      clef: 'TREBLE',
      physicalLocation: 'Schrank A',
      physicalCondition: 'WORN',
    });
    fixture.detectChanges();
  };

  beforeEach(() => {
    api.create.mockReset().mockReturnValue(of(part));
    api.update.mockReset().mockReturnValue(of(undefined));
  });

  it('saves a part and stays open for the next one, with the cursor on the instrument', () => {
    render();
    document.body.appendChild(fixture.nativeElement);
    expect(addAnother().disabled).toBe(true);
    fillIn();
    addAnother().click();
    fixture.detectChanges();

    expect(api.create).toHaveBeenCalledExactlyOnceWith('s1', expect.objectContaining({ partLabel: '1.' }));
    expect(added).toEqual([part]);
    expect(saved).toBe(0);
    expect(form.form.getRawValue()).toEqual({
      instrumentId: '',
      partLabel: '',
      pages: '',
      clef: null,
      notationType: null,
      notes: '',
      physicalLocation: 'Schrank A',
      physicalCondition: null,
    });
    expect(document.activeElement?.id).toBe('instr-instrument');
    expect(labels()).toContain('common.close');
    expect(labels()).not.toContain('sheets.instrumentations.cancel');
  });

  it('keeps what was entered when saving fails', () => {
    api.create.mockReturnValue(throwError(() => new Error('409')));
    render();
    fillIn();
    addAnother().click();
    fixture.detectChanges();
    expect(added).toEqual([]);
    expect(form.form.value.partLabel).toBe('1.');
    expect(addAnother().disabled).toBe(false);
    expect(labels()).toContain('sheets.instrumentations.cancel');
  });

  it('cannot save the same part twice while it is being saved', () => {
    api.create.mockReturnValue(new Subject());
    render();
    fillIn();
    addAnother().click();
    fixture.detectChanges();
    expect(addAnother().disabled).toBe(true);
  });

  it('"Save" reports the part as saved, so that the dialog closes', () => {
    render();
    fillIn();
    fixture.nativeElement.querySelector('button[type=submit]').click();
    expect([saved, added.length]).toEqual([1, 0]);
  });

  it('offers no next part when editing one', () => {
    render(part);
    expect(addAnother()).toBeNull();
    form.submit();
    expect(api.update).toHaveBeenCalledOnce();
    expect(saved).toBe(1);
  });
});
