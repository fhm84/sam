import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { MessageService } from '@openng/optimus-ui/api';
import { of, Subject } from 'rxjs';

import { TakeOverParts } from './take-over-parts';
import { EnsemblesApiService, InstrumentationsApiService, SheetsApiService } from '../../../core/api';
import { TranslationService } from '../../../core/translation.service';
import { Ensemble, Instrumentation, PartSuggestion, PartSuggestions, SheetMusic } from '../../../model/datamodels';

const horn = { id: 'HORN', name: 'Horn', transposition: 'F' as const };
const flute = { id: 'FLUTE', name: 'Flute' };
const part = (instrument: PartSuggestion['instrument'], partLabel: string | undefined, usual: boolean): PartSuggestion => ({
  instrument,
  partLabel,
  usual,
  clef: 'TREBLE',
  section: instrument === flute ? 'WOODWIND' : 'BRASS',
});
const usualParts: PartSuggestions = {
  basis: 'PUBLISHER',
  sheetCount: 7,
  parts: [part(flute, undefined, true), part(horn, '1.', true), part(horn, '2.', true), part(horn, '3.', false)],
};

describe('TakeOverParts', () => {
  async function render(existing: Instrumentation[] = [], ensembles: Ensemble[] = []) {
    const saved = new Subject<void>();
    const api = { suggest: vi.fn(() => of(usualParts)), createBulk: vi.fn(() => saved) };
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        MessageService,
        { provide: InstrumentationsApiService, useValue: api },
        { provide: EnsemblesApiService, useValue: { find: () => of({ data: ensembles }) } },
        { provide: SheetsApiService, useValue: { find: () => of({ data: [{ id: 's2', title: 'Waltz' }], totalCount: 1 }) } },
        {
          provide: TranslationService,
          useValue: { t: (k: string, p?: Record<string, unknown>) => (p ? `${k} ${JSON.stringify(p)}` : k) },
        },
      ],
    });
    const fixture = TestBed.createComponent(TakeOverParts);
    fixture.componentRef.setInput('sheet', { id: 's1', title: 'March', publisher: 'Example' } satisfies SheetMusic);
    fixture.componentRef.setInput('existing', existing);
    const added = vi.fn();
    fixture.componentInstance.added.subscribe(added);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const choice = (name: string) =>
      [...element.querySelectorAll<HTMLButtonElement>('[data-testid=take-over-part]')].find((b) => b.ariaLabel?.startsWith(name))!;
    const click = async (button: HTMLElement) => {
      button.click();
      await fixture.whenStable();
    };
    const source = (name: string) =>
      click([...element.querySelectorAll<HTMLElement>('p-togglebutton')].find((b) => b.textContent?.includes(`sources.${name}`))!);
    const saveButton = () => element.querySelector<HTMLButtonElement>('[data-testid=btn-take-over] button')!;
    return { fixture, api, saved, added, element, choice, click, source, saveButton };
  }

  it('starts with the usual parts chosen and the rarer ones on offer', async () => {
    const { api, element, choice } = await render();
    expect(api.suggest).toHaveBeenCalledExactlyOnceWith('s1', {});
    expect(choice('Flute').ariaPressed).toBe('true');
    expect(choice('Horn (F) · 1.').ariaPressed).toBe('true');
    expect(choice('Horn (F) · 3.').ariaPressed).toBe('false');
    expect(element.textContent).toContain('hints.PUBLISHER {"count":7,"publisher":"Example","title":""}');
    expect([...element.querySelectorAll('h3')].map((h) => h.textContent)).toEqual([
      'sheets.instrumentations.takeOver.sections.WOODWIND',
      'sheets.instrumentations.takeOver.sections.BRASS',
    ]);
  });

  it('saves the chosen parts in one request and says so once they are saved', async () => {
    const { fixture, api, saved, added, choice, click, saveButton } = await render();
    await click(choice('Horn (F) · 2.'));
    await click(choice('Horn (F) · 3.'));
    await click(saveButton());

    expect(api.createBulk).toHaveBeenCalledExactlyOnceWith('s1', [
      { instrumentId: 'FLUTE', partLabel: undefined, clef: 'TREBLE' },
      { instrumentId: 'HORN', partLabel: '1.', clef: 'TREBLE' },
      { instrumentId: 'HORN', partLabel: '3.', clef: 'TREBLE' },
    ]);
    expect(saveButton().disabled).toBe(true);
    expect(added).not.toHaveBeenCalled();
    saved.next();
    await fixture.whenStable();
    expect(added).toHaveBeenCalledOnce();
  });

  it('keeps the choice for another try when saving fails', async () => {
    const { fixture, saved, added, choice, click, saveButton } = await render();
    await click(choice('Horn (F) · 2.'));
    await click(saveButton());
    saved.error(new Error('500'));
    await fixture.whenStable();
    expect(saveButton().disabled).toBe(false);
    expect(choice('Horn (F) · 2.').ariaPressed).toBe('false');
    expect(added).not.toHaveBeenCalled();
  });

  it('leaves out the parts the sheet has already', async () => {
    const { api, choice, click, saveButton } = await render([
      { id: 'i1', instrument: horn, partLabel: '1', clef: 'TREBLE' },
      { id: 'i2', instrument: flute, clef: 'TREBLE' },
    ] as Instrumentation[]);
    expect(choice('Horn (F) · 1.').disabled).toBe(true);
    expect(choice('Horn (F) · 1.').ariaLabel).toContain('addSeveral.exists');
    await click(saveButton());
    expect(api.createBulk).toHaveBeenCalledWith('s1', [{ instrumentId: 'HORN', partLabel: '2.', clef: 'TREBLE' }]);
  });

  it('starring the sheet keeps the choice, another publisher asks again', async () => {
    const { fixture, api, choice, click } = await render();
    await click(choice('Horn (F) · 2.'));
    fixture.componentRef.setInput('sheet', { id: 's1', title: 'March', publisher: 'Example', favorite: true });
    await fixture.whenStable();
    expect(choice('Horn (F) · 2.').ariaPressed).toBe('false');
    expect(api.suggest).toHaveBeenCalledOnce();

    fixture.componentRef.setInput('sheet', { id: 's1', title: 'March', publisher: 'Another' });
    await fixture.whenStable();
    expect(api.suggest).toHaveBeenCalledTimes(2);
  });

  it("takes over another sheet's parts once that sheet is chosen", async () => {
    const { api, element, click, source, choice, saveButton } = await render();
    await source('sheet');
    expect(choice('Flute')).toBeUndefined();
    expect(saveButton().disabled).toBe(true);
    await click(element.querySelector<HTMLElement>('[data-testid=target-sheet-row-s2]')!);
    expect(api.suggest).toHaveBeenLastCalledWith('s1', { fromSheet: 's2' });
    expect(choice('Flute').ariaPressed).toBe('true');
  });

  it('takes the only ensemble by itself, but lets the user choose among several', async () => {
    const one = await render([], [{ id: 'e1', name: 'Band' }] as Ensemble[]);
    await one.source('ensemble');
    expect(one.api.suggest).toHaveBeenLastCalledWith('s1', { fromEnsemble: 'e1' });
    expect(one.element.querySelector('p-select')).toBeNull();

    TestBed.resetTestingModule();
    const two = await render([], [{ id: 'e1', name: 'Band' }, { id: 'e2', name: 'Youth band' }] as Ensemble[]);
    await two.source('ensemble');
    expect(two.api.suggest).toHaveBeenCalledOnce();
    expect(two.element.querySelector('p-select')).not.toBeNull();
  });
});
