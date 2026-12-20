import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { of, Subject } from 'rxjs';

import { MessageService } from '@openng/optimus-ui/api';

import { AddSheetDialog } from './add-sheet-dialog';
import { CollectionsApiService, SheetsApiService } from '../../../core/api';
import { TranslationService } from '../../../core/translation.service';
import { SheetMusicSearchResult } from '../../../model/datamodels';

/** An OnPush page around the dialog, as the collection's page is. */
@Component({
  imports: [AddSheetDialog],
  template: `<app-add-sheet-dialog collectionId="col-1" [(visible)]="open" (added)="added = added + 1" />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Host {
  readonly open = signal(false);
  added = 0;
}

const sheets = [
  { id: 's1', title: 'March', composer: { name: 'Sousa' } },
  { id: 's2', title: 'Waltz' },
] as SheetMusicSearchResult[];

describe('AddSheetDialog', () => {
  let collectionsApi: { addItem: ReturnType<typeof vi.fn> };
  let sheetsApi: { find: ReturnType<typeof vi.fn>; load: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    collectionsApi = { addItem: vi.fn().mockReturnValue(of({})) };
    sheetsApi = {
      find: vi.fn().mockReturnValue(of({ data: sheets, totalCount: 2 })),
      load: vi.fn().mockReturnValue(of({ id: 's1', title: 'March', difficultyLevel: 3, tags: ['parade'] })),
    };
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        MessageService,
        { provide: CollectionsApiService, useValue: collectionsApi },
        { provide: SheetsApiService, useValue: sheetsApi },
        { provide: TranslationService, useValue: { t: (k: string) => k } },
      ],
    });
  });

  afterEach(() => document.body.querySelectorAll('.p-dialog-mask, .p-dialog').forEach((e) => e.remove()));

  function open() {
    const fixture = TestBed.createComponent(Host);
    const host = fixture.componentInstance;
    host.open.set(true);
    fixture.detectChanges();
    const q = (selector: string) => document.querySelector<HTMLElement>(selector);
    const button = (id: string) => q(`[data-testid="${id}"] button`) as HTMLButtonElement;
    const pick = (id: string) => {
      q(`[data-testid="sheet-search-row-${id}"]`)!.click();
      fixture.detectChanges();
    };
    return { fixture, host, q, button, pick };
  }

  it('loads the first page of sheets once on opening', () => {
    const { q } = open();
    expect(sheetsApi.find).toHaveBeenCalledOnce();
    expect(sheetsApi.find).toHaveBeenCalledWith({ query: undefined, page: 0, size: 10 });
    expect(q('[data-testid="sheet-search-results"]')!.textContent).toContain('Waltz');
  });

  it('adds the picked sheet with its label and closes', () => {
    const { fixture, host, q, button, pick } = open();
    expect(button('btn-save-add-sheet').disabled).toBe(true);

    pick('s1');
    expect(q('.selected-block')!.textContent).toContain('Sousa');
    const label = q('[data-testid="input-identifier"]') as HTMLInputElement;
    label.value = '12';
    label.dispatchEvent(new Event('input'));
    button('btn-save-add-sheet').click();
    fixture.detectChanges();

    expect(collectionsApi.addItem).toHaveBeenCalledWith('col-1', { type: 'SHEET', identifier: '12', sheetId: 's1' });
    expect(host.added).toBe(1);
    expect(host.open()).toBe(false);
  });

  it('stays open for the next sheet with "create another"', () => {
    const { fixture, host, q, button, pick } = open();
    (q('#create-another') as HTMLInputElement).click();
    fixture.detectChanges();
    pick('s2');
    button('btn-save-add-sheet').click();
    fixture.detectChanges();

    expect(host.added).toBe(1);
    expect(host.open()).toBe(true);
    expect(q('.selected-block')).toBeNull();
  });

  it('starts afresh when opened again', () => {
    const { fixture, host, q, pick } = open();
    pick('s1');
    host.open.set(false);
    fixture.detectChanges();
    host.open.set(true);
    fixture.detectChanges();
    expect(q('.selected-block')).toBeNull();
  });

  it('shows a preview of a sheet without picking it', () => {
    const { fixture, q } = open();
    q('[data-testid="btn-preview-sheet-s1"] button')!.click();
    fixture.detectChanges();
    expect(sheetsApi.load).toHaveBeenCalledWith('s1');
    const preview = q('[data-testid="dialog-sheet-preview"]')!;
    expect(preview.textContent).toContain('sheets.difficultyLevels.MEDIUM');
    expect(preview.textContent).toContain('parade');
    expect(q('.selected-block')).toBeNull();
  });

  it('keeps Save usable again when adding fails', () => {
    const response = new Subject<never>();
    collectionsApi.addItem.mockReturnValue(response);
    const { fixture, host, button, pick } = open();
    pick('s1');
    button('btn-save-add-sheet').click();
    fixture.detectChanges();
    expect(button('btn-save-add-sheet').disabled).toBe(true);

    response.error(new Error('offline'));
    fixture.detectChanges();
    expect(button('btn-save-add-sheet').disabled).toBe(false);
    expect(host.open()).toBe(true);
  });
  it('an add answered after closing and opening again keeps Save disabled until then, and leaves the dialog open', () => {
    const response = new Subject<void>();
    collectionsApi.addItem.mockReturnValue(response);
    const { fixture, host, q, button, pick } = open();
    pick('s1');
    button('btn-save-add-sheet').click();
    fixture.detectChanges();

    host.open.set(false);
    fixture.detectChanges();
    host.open.set(true);
    fixture.detectChanges();
    pick('s2');
    expect(button('btn-save-add-sheet').disabled).toBe(true);

    response.next();
    response.complete();
    fixture.detectChanges();
    expect(host.added).toBe(1);
    expect(host.open()).toBe(true);
    expect(q('.selected-block')!.textContent).toContain('Waltz');
    expect(button('btn-save-add-sheet').disabled).toBe(false);
  });
});
