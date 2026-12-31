import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { CollectionsApiService } from '../../../core/api/collections-api.service';
import { DocumentsApiService } from '../../../core/api/documents-api.service';
import { MyAccessService } from '../../../core/auth/my-access.service';
import { TranslationService } from '../../../core/translation.service';
import { CollectionItem, NextConcert as Concert } from '../../../model/datamodels';
import { toLocalDateString } from '../../../shared/utils/date.utils';
import { NextConcert } from './next-concert';

const piece = (id: string, more: Partial<CollectionItem> = {}) =>
  ({ id, type: 'SHEET', sheetId: 's-' + id, title: 'Piece ' + id, identifier: '', ...more }) as CollectionItem;
const part = (id: string, name: string) => ({ id, instrument: { id: name, name }, attachments: [] }) as any;

describe('NextConcert', () => {
  function render(concert: Partial<Concert>, setlist = {}, items: CollectionItem[] = [], hasOwnParts = true) {
    const inThreeDays = new Date();
    inThreeDays.setDate(inThreeDays.getDate() + 3);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        { provide: CollectionsApiService, useValue: { listItems: () => of({ data: items }) } },
        { provide: DocumentsApiService, useValue: {} },
        { provide: MyAccessService, useValue: { hasOwnParts: signal(hasOwnParts) } },
        {
          provide: TranslationService,
          useValue: { t: (k: string, p?: object) => [k, ...Object.values(p ?? {})].join(' '), formatLocale: () => 'de-DE', version: signal(0) },
        },
      ],
    });
    const fixture = TestBed.createComponent(NextConcert);
    fixture.componentRef.setInput('concert', {
      collection: { id: 'c1', name: 'Frühjahrskonzert', date: toLocalDateString(inThreeDays), ...setlist },
      pieceCount: 12,
      ...concert,
    });
    fixture.componentRef.setInput('showProgramme', true);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    return {
      element,
      find: (id: string) => element.querySelector<HTMLElement>(`[data-testid="${id}"]`),
      rows: () => Array.from(element.querySelectorAll('li'), (li) => li.textContent!.replace(/\s+/g, ' ').trim()),
      update: () => fixture.detectChanges(),
    };
  }

  it('says when and where it is, and how soon', () => {
    const { find } = render({ endsAt: '21:05:00' }, { startTime: '19:30:00', venue: 'Stadthalle' });

    expect(find('next-concert-soon')!.textContent).toBe('in 3 Tagen');
    expect(find('next-concert-facts')!.textContent).toMatch(/19:30 – 21:05\s+Stadthalle/);
    expect(find('next-concert-open')!.getAttribute('href')).toBe('/collections/c1');
  });

  it('marks the end as a guess when lengths are missing, and leaves out what is unknown', () => {
    expect(render({ endsAt: '20:10:00', piecesWithoutDuration: 2 }, { startTime: '19:30:00' }).find('next-concert-facts')!.textContent)
      .toContain('19:30 – ~20:10');
    TestBed.resetTestingModule();
    expect(render({}).element.querySelector('.pi-clock, .pi-map-marker')).toBeNull();
  });

  it('shows the coverage only when the server sends it', () => {
    expect(render({}).find('next-concert-coverage')).toBeNull();
    TestBed.resetTestingModule();
    expect(render({ incompletePieces: 2 }).find('next-concert-coverage')!.textContent).toContain('home.nextConcert.incomplete 2 12');
    TestBed.resetTestingModule();
    expect(render({ incompletePieces: 0 }).find('next-concert-coverage')!.textContent).toContain('home.nextConcert.complete');
  });

  it('lists the programme with the own part, else a stand-in, else says there is none', () => {
    const { rows } = render({}, {}, [
      piece('1', { myInstrumentations: [part('p1', 'Horn')], standInInstrumentations: [part('p2', 'Tenorhorn')] }),
      { id: '2', type: 'TEXT', textContent: 'Pause' } as CollectionItem,
      piece('3', { myInstrumentations: [], standInInstrumentations: [part('p3', 'Tenorhorn')] }),
      piece('4', { myInstrumentations: [], standInInstrumentations: [] }),
    ]);

    expect(rows()).toEqual([
      '1Piece 1 partDownload.withoutFile Horn',
      '2Pause',
      '3Piece 3 partDownload.withoutFile Tenorhorn',
      '4Piece 4home.nextConcert.noPart',
    ]);
  });

  it('leaves the parts out for those who play no instrument', () => {
    expect(render({}, {}, [piece('1')], false).rows()).toEqual(['1Piece 1']);
  });

  it('shows a long programme in full on request', () => {
    const { rows, find, update } = render({}, {}, Array.from({ length: 11 }, (_, i) => piece(String(i))));
    expect(rows()).toHaveLength(5);

    find('next-concert-show-all')!.click();
    update();
    expect(rows()).toHaveLength(11);
    expect(find('next-concert-show-all')).toBeNull();
  });
});
