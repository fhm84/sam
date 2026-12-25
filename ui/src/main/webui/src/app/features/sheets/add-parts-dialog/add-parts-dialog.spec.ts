import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MessageService } from '@openng/optimus-ui/api';
import { of, throwError } from 'rxjs';

import { AddPartsDialog } from './add-parts-dialog';
import { PartsRow } from './new-parts';
import { InstrumentationsApiService } from '../../../core/api';
import { InstrumentsApiService } from '../../../core/api/instruments-api.service';
import { TranslationService } from '../../../core/translation.service';
import { Instrumentation } from '../../../model/datamodels';

describe('AddPartsDialog', () => {
  const horn = { id: 'horn', name: 'Horn', transposition: 'F' };
  const createBulk = vi.fn();
  const toast = vi.fn();
  let fixture: ComponentFixture<AddPartsDialog>;
  let added: number;

  const dialog = () => fixture.componentInstance as any;
  const rows = (): PartsRow[] => dialog().rows();
  const fill = (index: number, values: Partial<PartsRow>) => {
    dialog().change(rows()[index], values);
    fixture.detectChanges();
  };
  // The dialog is appended to the body
  const query = (selector: string) => document.querySelector(selector) as HTMLElement;
  const saveButton = () => query('[data-testid=btn-save-parts] button') as HTMLButtonElement;

  beforeEach(() => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
    createBulk.mockReset().mockReturnValue(of(undefined));
    toast.mockReset();
    TestBed.configureTestingModule({
      providers: [
        { provide: InstrumentationsApiService, useValue: { createBulk } },
        { provide: InstrumentsApiService, useValue: { find: () => of({ data: [horn], totalCount: 1 }) } },
        { provide: MessageService, useValue: { add: toast } },
        { provide: TranslationService, useValue: { t: (k: string) => k, version: () => 0 } },
      ],
    });
    fixture = TestBed.createComponent(AddPartsDialog);
    fixture.componentRef.setInput('sheetId', 's1');
    fixture.componentRef.setInput('existing', [{ id: 'p1', instrument: horn, partLabel: '1.' } as Instrumentation]);
    fixture.componentRef.setInput('visible', true);
    added = 0;
    fixture.componentInstance.added.subscribe(() => added++);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    vi.unstubAllGlobals();
  });

  it('saves the new parts of all rows in one request and leaves out those the sheet has', () => {
    fill(0, { instrumentId: 'horn', labels: '1., 2., 3.' });
    fill(1, { instrumentId: 'tuba', clef: 'BASS' });
    expect(query('[data-testid=parts-preview]').textContent).toContain('addSeveral.exists');
    saveButton().click();

    expect(createBulk).toHaveBeenCalledExactlyOnceWith('s1', [
      { instrumentId: 'horn', partLabel: '2.', clef: undefined },
      { instrumentId: 'horn', partLabel: '3.', clef: undefined },
      { instrumentId: 'tuba', partLabel: undefined, clef: 'BASS' },
    ]);
    expect(fixture.componentInstance.visible()).toBe(false);
    expect(added).toBe(1);
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success' }));
  });

  it('always has an empty row to go on with', () => {
    expect(rows()).toHaveLength(1);
    fill(0, { instrumentId: 'horn' });
    fill(0, { labels: '2.' });
    expect(rows()).toHaveLength(2);
    dialog().removeRow(rows()[0]);
    expect(rows()).toHaveLength(1);
    expect(rows()[0].instrumentId).toBeNull();
  });

  it('Enter in the labels goes on to the next instrument', async () => {
    fill(0, { instrumentId: 'horn', labels: '2.' });
    query(`#parts-labels-${rows()[0].id}`).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    fixture.detectChanges();
    await vi.waitFor(() => expect(document.activeElement?.id).toBe(`parts-instrument-${rows()[1].id}`));
  });

  it('does not save while a row has labels but no instrument, or when nothing is new', () => {
    expect(saveButton().disabled).toBe(true);
    fill(0, { instrumentId: 'horn', labels: '1.' });
    expect(saveButton().disabled).toBe(true);
    fill(0, { labels: '2.' });
    expect(saveButton().disabled).toBe(false);
    fill(1, { labels: '1.' });
    expect(saveButton().disabled).toBe(true);
    expect(document.body.textContent).toContain('addSeveral.instrumentMissing');
  });

  it('closes on Escape only while nothing is typed, which it would lose', () => {
    const escape = () => {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
      fixture.detectChanges();
    };
    fill(0, { labels: '2.' });
    escape();
    expect(dialog().visible()).toBe(true);

    fill(0, { labels: '' });
    escape();
    expect(dialog().visible()).toBe(false);
  });

  it('keeps the rows when saving fails, and starts afresh when opened again', () => {
    createBulk.mockReturnValue(throwError(() => new Error('500')));
    fill(0, { instrumentId: 'horn', labels: '2.' });
    saveButton().click();
    fixture.detectChanges();
    expect(fixture.componentInstance.visible()).toBe(true);
    expect(rows()[0].labels).toBe('2.');
    expect(added).toBe(0);
    expect(saveButton().disabled).toBe(false);

    fixture.componentRef.setInput('visible', false);
    fixture.detectChanges();
    fixture.componentRef.setInput('visible', true);
    fixture.detectChanges();
    expect(rows()).toHaveLength(1);
    expect(rows()[0].labels).toBe('');
  });
});
