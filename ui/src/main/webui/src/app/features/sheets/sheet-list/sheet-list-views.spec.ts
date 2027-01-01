import { ChangeDetectionStrategy, Component, signal, Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';

import { Tooltip } from '@openng/optimus-ui/tooltip';

import { SheetTable } from './sheet-table/sheet-table';
import { SheetCards } from './sheet-cards/sheet-cards';
import { LetterFilter } from './letter-filter/letter-filter';
import { SheetPage } from './sheet-list-view';
import { SheetSort } from './sheet-list-params';
import { SheetSelection } from './sheet-selection';
import { TranslationParams, TranslationService } from '../../../core/translation.service';
import { provideAuthStub } from '../../../core/auth/auth.testing';
import { SheetMusicSearchResult } from '../../../model/datamodels';

const MARCH = { id: 's1', title: 'March', favorite: false, metrics: { finalRank: 0.5 } } as SheetMusicSearchResult;
const WALTZ = { id: 's2', title: 'Waltz', favorite: true } as SheetMusicSearchResult;

@Component({
  imports: [SheetTable, SheetCards],
  template: `
    @if (cards()) {
      <app-sheet-cards
        [sheets]="sheets()"
        [first]="first()"
        [rows]="20"
        [totalRecords]="45"
        [showMatch]="showMatch()"
        [selection]="selection()"
        (pageChange)="pages.push($event)"
        (sheetOpen)="events.push('open ' + $event.id)"
        (favoriteToggle)="events.push('favorite ' + $event.id)"
        (addToCollection)="events.push('collection ' + $event.id)"
        (edit)="events.push('edit ' + $event.id)"
        (remove)="events.push('remove ' + $event.id)"
      />
    } @else {
      <app-sheet-table
        [sheets]="sheets()"
        [sort]="sort()"
        (sortChange)="sorts.push($event)"
        [first]="first()"
        [rows]="20"
        [totalRecords]="45"
        [showMatch]="showMatch()"
        [selection]="selection()"
        (pageChange)="pages.push($event)"
        (sheetOpen)="events.push('open ' + $event.id)"
        (favoriteToggle)="events.push('favorite ' + $event.id)"
        (addToCollection)="events.push('collection ' + $event.id)"
        (edit)="events.push('edit ' + $event.id)"
        (remove)="events.push('remove ' + $event.id)"
      />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Host {
  readonly cards = signal(false);
  readonly sheets = signal([MARCH, WALTZ]);
  readonly first = signal(0);
  readonly showMatch = signal(false);
  readonly sort = signal<SheetSort>('title');
  readonly sorts: SheetSort[] = [];
  readonly pages: SheetPage[] = [];
  readonly events: string[] = [];
  readonly selection = signal<SheetSelection | null>(null);
}

function setup(cards: boolean) {
  TestBed.configureTestingModule({
    providers: [
      provideNoopAnimations(),
      provideAuthStub(),
      {
        provide: TranslationService,
        useValue: { formatLocale: () => 'de-DE', t: (k: string, params?: TranslationParams) => (params ? `${k} ${JSON.stringify(params)}` : k) },
      },
    ],
  });
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.cards.set(cards);
  fixture.detectChanges();
  const click = (testId: string) => {
    (fixture.nativeElement.querySelector(`[data-testid="${testId}"] button`) as HTMLElement).click();
    fixture.detectChanges();
  };
  return { fixture, host: fixture.componentInstance, el: fixture.nativeElement as HTMLElement, click };
}

describe('sheet list views', () => {
  // jsdom has no ResizeObserver; the table's frozen actions column needs one
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;

  for (const [name, cards, rowId] of [
    ['table', false, 'sheet-row-s1'],
    ['cards', true, 'sheet-card-s1'],
  ] as const) {
    describe(name, () => {
      it('shows one entry per sheet', () => {
        const { el } = setup(cards);
        expect(el.querySelector(`[data-testid="${rowId}"]`)?.textContent).toContain('March');
        expect(el.textContent).toContain('Waltz');
      });

      it('opens a sheet on a click, but not on a click on one of its buttons', () => {
        const { host, el, click } = setup(cards);
        (el.querySelector(`[data-testid="${rowId}"]`) as HTMLElement).click();
        click('btn-favorite-s1');
        click('btn-add-to-collection-s1');
        click('btn-edit-sheet-s1');
        click('btn-delete-sheet-s1');
        expect(host.events).toEqual(['open s1', 'favorite s1', 'collection s1', 'edit s1', 'remove s1']);
      });

      it('chooses sheets for a bulk action without opening them, and only where that is offered', () => {
        const { fixture, host, el } = setup(cards);
        const box = () => el.querySelector<HTMLInputElement>('[data-testid="select-sheet-s1"] input');
        expect(box()).toBeNull();

        const selection = new SheetSelection();
        host.selection.set(selection);
        fixture.detectChanges();
        box()!.click();
        fixture.detectChanges();

        expect(selection.ids()).toEqual(['s1']);
        expect(el.querySelector(`[data-testid="${rowId}"]`)?.classList).toContain('row-selected');
        expect(host.events).toEqual([]);
      });

      it('says when a sheet was last played', () => {
        const { fixture, host, el } = setup(cards);
        host.sheets.set([{ ...MARCH, lastPlayed: '2026-06-14' as unknown as Date }, WALTZ]);
        fixture.detectChanges();
        expect(el.querySelector(`[data-testid="${rowId}"]`)?.textContent).toContain('14.06.2026');
        expect(el.textContent!.match(/\d\d\.\d\d\.\d{4}/g)).toHaveLength(1);
      });

      it('counts the attachments in the tooltip', () => {
        const { fixture, host } = setup(cards);
        host.sheets.set([{ ...MARCH, attachments: [{}, {}] } as SheetMusicSearchResult]);
        fixture.detectChanges();
        const tooltips = fixture.debugElement
          .queryAll(By.directive(Tooltip))
          .map((el) => el.injector.get(Tooltip).content);
        expect(tooltips).toContain('sheets.columns.attachmentsTooltip.sheetLevel {"count":2}');
      });

      it('shows the match score only after a text search', () => {
        const { fixture, host, el } = setup(cards);
        expect(el.querySelector('.score-pill')).toBeNull();
        host.showMatch.set(true);
        fixture.detectChanges();
        expect(el.querySelector('.score-pill')?.textContent).toContain('50%');
      });

      it('reports the page the user chose, not the one it shows', () => {
        const { fixture, host } = setup(cards);
        // The table reports its page once when it is created: that's no change
        expect(host.pages).toEqual([]);

        const view = fixture.debugElement.query(By.directive((cards ? SheetCards : SheetTable) as Type<unknown>))
          .componentInstance as any;
        view.changePage({ first: 20, rows: 20 });
        view.changePage({ first: 0, rows: 50 });
        view.changePage({ first: 0, rows: 20 });
        expect(host.pages).toEqual([
          { first: 20, rows: 20 },
          { first: 0, rows: 50 },
        ]);
      });

      it('says so when there are no sheets', () => {
        const { fixture, host, el } = setup(cards);
        host.sheets.set([]);
        fixture.detectChanges();
        expect(el.textContent).toContain('sheets.empty');
      });
    });
  }

  it('the table chooses the whole page from its header, and none of it again', () => {
    const { fixture, host, el } = setup(false);
    const selection = new SheetSelection();
    host.selection.set(selection);
    selection.toggle(WALTZ);
    fixture.detectChanges();
    const box = el.querySelector<HTMLInputElement>('[data-testid="select-page"] input')!;

    box.click();
    fixture.detectChanges();
    expect(selection.ids()).toEqual(['s2', 's1']);

    box.click();
    expect(selection.count()).toBe(0);
  });

  it('the table goes to the next page from its paginator', () => {
    const { fixture, host, el } = setup(false);
    (el.querySelector('.p-paginator-next') as HTMLElement).click();
    fixture.detectChanges();
    expect(host.pages).toEqual([{ first: 20, rows: 20 }]);
  });

  it('the table sorts by its headers, and shows the order it is given', () => {
    const { host, fixture } = setup(false);
    const header = (field: string) => fixture.nativeElement.querySelector(`th[psortablecolumn="${field}"]`) as HTMLElement;
    host.first.set(20);
    fixture.detectChanges();
    header('composer').click();
    expect(host.sorts).toEqual(['composer']);

    host.sort.set('composer');
    host.first.set(0);
    fixture.detectChanges();
    expect(header('composer').getAttribute('aria-sort')).toBe('ascending');
    header('composer').click();
    expect(host.sorts).toEqual(['composer', '-composer']);
    expect(host.pages).toEqual([]);

    // Best match first: nothing to sort by
    host.showMatch.set(true);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('th[aria-sort]')).toBeNull();
  });

  it('a card opens from its title button, the keyboard way in, once', () => {
    const { host, el } = setup(true);
    const title = el.querySelector('[data-testid="btn-open-sheet-s1"]') as HTMLButtonElement;
    expect(title.tagName).toBe('BUTTON');
    expect(title.type).toBe('button');
    title.click();
    expect(host.events).toEqual(['open s1']);
  });

  for (const [name, cards, rowId] of [
    ['table', false, 'sheet-row-s1'],
    ['cards', true, 'sheet-card-s1'],
  ] as const) {
    it(`every button in the ${name} has a name`, () => {
      const { el } = setup(cards);
      const buttons = [...el.querySelectorAll(`[data-testid="${rowId}"] button`)] as HTMLButtonElement[];
      expect(buttons.length).toBeGreaterThan(3);
      for (const b of buttons) {
        expect(b.getAttribute('aria-label') || b.textContent?.trim(), b.outerHTML.slice(0, 120)).toBeTruthy();
      }
    });
  }

  it('the cards go to the next page from their paginator', () => {
    const { fixture, host, el } = setup(true);
    (el.querySelector('.p-paginator-next') as HTMLElement).click();
    fixture.detectChanges();
    expect(host.pages).toEqual([{ first: 20, rows: 20 }]);
  });
});

@Component({
  imports: [LetterFilter],
  template: `<app-letter-filter [available]="['A', 'M']" [selected]="'M'" (letterSelect)="picked.push($event)" />`,
})
class LetterHost {
  readonly picked: string[] = [];
}

describe('LetterFilter', () => {
  it('offers only the letters titles start with, and marks the selected one', () => {
    const fixture = TestBed.createComponent(LetterHost);
    fixture.detectChanges();
    const button = (l: string) => fixture.nativeElement.querySelector(`[data-testid="alpha-btn-${l}"]`) as HTMLButtonElement;

    expect(button('A').disabled).toBe(false);
    expect(button('B').disabled).toBe(true);
    expect(button('M').classList).toContain('active');
    expect(button('M').getAttribute('aria-pressed')).toBe('true');

    button('A').click();
    button('B').click();
    button('M').click();
    expect(fixture.componentInstance.picked).toEqual(['A', 'M']);
  });
});
