import { HttpResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { MessageService } from '@openng/optimus-ui/api';

import { CollectionsApiService, SheetsApiService } from '../../../../core/api';
import { MyAccessService } from '../../../../core/auth/my-access.service';
import { TranslationParams, TranslationService } from '../../../../core/translation.service';
import { SheetCollection, SheetMusicSearchResult } from '../../../../model/datamodels';
import { MAX_SELECTED, SheetSelection } from '../sheet-selection';
import { SelectionBar } from './selection-bar';

const MARCH = { id: 's1', title: 'March' } as SheetMusicSearchResult;
const WALTZ = { id: 's2', title: 'Waltz' } as SheetMusicSearchResult;
const CONCERT = { id: 'c1', name: 'Concert' } as SheetCollection;

describe('SelectionBar', () => {
  const addSheets = vi.fn();
  const exportSheets = vi.fn();
  const messages = vi.fn();

  beforeEach(() => {
    // jsdom has no matchMedia, which the split button's menu asks for its breakpoint
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    addSheets.mockReset().mockReturnValue(of({ added: 1, alreadyThere: 0 }));
    exportSheets.mockReset();
    messages.mockReset();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function setup(managesCollections = true) {
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        { provide: MessageService, useValue: { add: messages } },
        { provide: SheetsApiService, useValue: { exportSheets } },
        { provide: CollectionsApiService, useValue: { addSheets, find: () => of({ data: [], totalCount: 0 }) } },
        { provide: MyAccessService, useValue: { managesCollections: signal(managesCollections) } },
        {
          provide: TranslationService,
          useValue: { t: (k: string, params?: TranslationParams) => (params ? `${k} ${JSON.stringify(params)}` : k) },
        },
      ],
    });
    const selection = new SheetSelection();
    selection.toggle(WALTZ);
    const fixture = TestBed.createComponent(SelectionBar);
    fixture.componentRef.setInput('selection', selection);
    fixture.componentRef.setInput('sheets', [MARCH, WALTZ]);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const find = (testId: string) => el.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
    return { fixture, selection, find, bar: fixture.componentInstance as any };
  }

  it('says how many are chosen, and chooses the rest of the page', () => {
    const { fixture, selection, find } = setup();
    expect(find('selection-count')?.textContent).toContain('{"count":1}');

    find('btn-select-page')!.click();
    fixture.detectChanges();

    expect(selection.ids()).toEqual(['s2', 's1']);
    expect(find('btn-select-page')).toBeNull();
  });

  it('offers adding to a collection only to those who change collections', () => {
    expect(setup(false).find('btn-add-selection')).toBeNull();
  });

  it('adds the sheets to the chosen collection and is done with them', () => {
    addSheets.mockReturnValue(of({ added: 1, alreadyThere: 1 }));
    const { selection, bar } = setup();
    const added = vi.fn();
    bar.added.subscribe(added);
    selection.toggle(MARCH);
    bar.openDialog();
    bar.add();
    expect(addSheets).not.toHaveBeenCalled();

    bar.collection.set(CONCERT);
    bar.add();

    expect(addSheets).toHaveBeenCalledWith('c1', ['s2', 's1']);
    expect(added).toHaveBeenCalledOnce();
    expect(selection.count()).toBe(0);
    expect(bar.dialogVisible()).toBe(false);
    expect(messages).toHaveBeenCalledWith({
      severity: 'success',
      summary: 'sheets.selection.added {"count":1,"name":"Concert"}',
      detail: 'sheets.selection.alreadyThere {"count":1}',
    });
  });

  it('keeps the sheets and the dialog when adding fails', () => {
    addSheets.mockReturnValue(throwError(() => new Error('offline')));
    const { selection, bar } = setup();
    bar.openDialog();
    bar.collection.set(CONCERT);
    bar.add();

    expect(selection.ids()).toEqual(['s2']);
    expect(bar.dialogVisible()).toBe(true);
    expect(bar.adding()).toBe(false);
  });

  it('saves the export and keeps the sheets chosen', () => {
    const zip = new Blob(['zip']);
    const createObjectURL = vi.fn(() => 'blob:zip');
    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL: vi.fn() });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    exportSheets.mockReturnValue(of(new HttpResponse({ body: zip })));
    const { selection, find } = setup();

    find('btn-export-selection')!.querySelector('button')!.click();

    expect(exportSheets).toHaveBeenCalledWith(['s2'], 'ZIP');
    expect(createObjectURL).toHaveBeenCalledWith(zip);
    expect(selection.count()).toBe(1);
  });

  it('says so when there was nothing to export', () => {
    exportSheets.mockReturnValue(of(new HttpResponse({ status: 204, body: null })));
    setup().bar.export('CSV');

    expect(messages).toHaveBeenCalledWith({ severity: 'error', summary: 'sheets.export.error' });
  });

  it('acts on no more sheets than the server takes at once', () => {
    const { fixture, selection, find } = setup();
    selection.set(Array.from({ length: MAX_SELECTED }, (_, i) => ({ id: `${i}` }) as SheetMusicSearchResult), true);
    fixture.detectChanges();

    expect(find('selection-too-many')).not.toBeNull();
    expect(find('btn-add-selection')!.querySelector('button')!.disabled).toBe(true);
    expect(find('btn-export-selection')!.querySelector('button')!.disabled).toBe(true);
  });
});
