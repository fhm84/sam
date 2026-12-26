import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Select } from '@openng/optimus-ui/select';
import { of, Subject, throwError } from 'rxjs';

import { InstrumentationForm } from './instrumentation-form';
import { InstrumentationsApiService } from '../../core/api';
import { InstrumentsApiService } from '../../core/api/instruments-api.service';
import { TranslationService } from '../../core/translation.service';
import { Instrumentation } from '../../model/datamodels';

describe('InstrumentationForm', () => {
  const horn = { id: 'horn', name: 'Horn', transposition: 'F', defaultClef: 'TREBLE' };
  const tuba = { id: 'tuba', name: 'Tuba', defaultClef: 'BASS' };
  const drums = { id: 'drums', name: 'Drums' };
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
        { provide: InstrumentsApiService, useValue: { find: () => of({ data: [horn, tuba, drums], totalCount: 3 }) } },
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

  describe('default clef', () => {
    const choose = (id: string) =>
      fixture.debugElement
        .query(By.css('#instr-instrument'))
        .injector.get(Select)
        .onOptionSelect(new Event('click'), { label: id, value: id });
    const clef = () => form.form.controls.clef.value;

    it('follows the instrument, also for the next part', () => {
      render();
      choose('horn');
      expect(clef()).toBe('TREBLE');
      choose('tuba');
      expect(clef()).toBe('BASS');
      choose('drums');
      expect(clef()).toBeNull();
      choose('horn');
      fixture.detectChanges();
      addAnother().click();
      expect(clef()).toBeNull();
      choose('tuba');
      expect(clef()).toBe('BASS');
    });

    it("leaves the user's choice alone, also none", () => {
      render();
      form.form.controls.clef.markAsDirty();
      choose('tuba');
      expect(clef()).toBeNull();
    });

    it('is not filled in by opening a part without a clef, and keeps the clef a part has', () => {
      render({ ...part, clef: undefined });
      expect(clef()).toBeNull();
      choose('tuba');
      expect(clef()).toBe('BASS');

      fixture.componentRef.setInput('instrumentation', { ...part, clef: 'TENOR' });
      fixture.detectChanges();
      choose('tuba');
      expect(clef()).toBe('TENOR');
    });
  });

  it('offers no next part when editing one', () => {
    render(part);
    expect(addAnother()).toBeNull();
    form.submit();
    expect(api.update).toHaveBeenCalledOnce();
    expect(saved).toBe(1);
  });
});
