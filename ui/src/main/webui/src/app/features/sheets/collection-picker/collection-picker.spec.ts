import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { of, throwError } from 'rxjs';

import { CollectionsApiService } from '../../../core/api';
import { TranslationService } from '../../../core/translation.service';
import { SheetCollection } from '../../../model/datamodels';
import { CollectionPicker } from './collection-picker';

const SPRING = { id: 'c1', name: 'Spring concert', type: 'SETLIST' } as SheetCollection;
const FOLDER = { id: 'c2', name: 'Red folder', type: 'FOLDER' } as SheetCollection;

describe('CollectionPicker', () => {
  const find = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers();
    find.mockReset().mockReturnValue(of({ data: [SPRING, FOLDER], totalCount: 2 }));
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        { provide: CollectionsApiService, useValue: { find } },
        { provide: TranslationService, useValue: { t: (k: string) => k } },
      ],
    });
  });
  afterEach(() => vi.useRealTimers());

  function setup(exclude: SheetCollection[] = []) {
    const fixture = TestBed.createComponent(CollectionPicker);
    fixture.componentRef.setInput('exclude', exclude);
    fixture.detectChanges();
    vi.runAllTicks();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, el, rows: () => [...el.querySelectorAll<HTMLElement>('[data-testid^="collection-search-row-"]')] };
  }

  it('offers the collections the user may change, asked for once', () => {
    const { rows } = setup();

    expect(find).toHaveBeenCalledOnce();
    expect(find).toHaveBeenCalledWith({ name: undefined, page: 0, size: 10, writable: true });
    expect(rows()).toHaveLength(2);
  });

  it('leaves out the excluded ones', () => {
    expect(setup([SPRING]).rows().map((row) => row.dataset['testid'])).toEqual(['collection-search-row-c2']);
  });

  it('chooses the clicked one, and forgets it on a new search', () => {
    const { fixture, el, rows } = setup();
    rows()[0].click();
    expect(fixture.componentInstance.selected()).toBe(SPRING);

    const search = el.querySelector<HTMLInputElement>('[data-testid="input-search-collection"]')!;
    search.value = 'red';
    search.dispatchEvent(new Event('input'));
    vi.advanceTimersByTime(300);

    expect(find).toHaveBeenLastCalledWith({ name: 'red', page: 0, size: 10, writable: true });
    expect(fixture.componentInstance.selected()).toBeNull();
  });

  it('searches again after a failed request', () => {
    find.mockReturnValueOnce(throwError(() => new Error('offline')));
    const { fixture, el, rows } = setup();
    expect(rows()).toHaveLength(0);

    const search = el.querySelector<HTMLInputElement>('[data-testid="input-search-collection"]')!;
    search.dispatchEvent(new Event('input'));
    vi.advanceTimersByTime(300);
    fixture.detectChanges();

    expect(rows()).toHaveLength(2);
  });
});
