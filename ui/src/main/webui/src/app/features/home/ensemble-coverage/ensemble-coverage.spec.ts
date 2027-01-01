import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { EnsemblesApiService } from '../../../core/api/ensembles-api.service';
import { provideAuthStub } from '../../../core/auth/auth.testing';
import { MyAccessService } from '../../../core/auth/my-access.service';
import { Roles } from '../../../core/auth/roles';
import { TranslationService } from '../../../core/translation.service';
import { CoverageCounts, NearCompleteSheet, VoiceGap, VoiceRecommendation } from '../../../model/datamodels';
import { EnsembleCoverage } from './ensemble-coverage';

const sheets = (count: number): NearCompleteSheet[] =>
  Array.from({ length: count }, (_, i) => ({ sheetId: 's' + i, title: 'Piece ' + i, composer: 'Verdi', arranger: 'Schmalz', voiceLabel: 'Tuba' }));

describe('EnsembleCoverage', () => {
  let api: Record<string, ReturnType<typeof vi.fn>>;

  function render(counts: CoverageCounts, gaps: VoiceGap[] = [], near = sheets(0), roles: string[] = [Roles.MUSIC_LIBRARIAN], ensembles = 1, failing = false, recommendations: VoiceRecommendation[] = []) {
    api = {
      find: vi.fn(() => of({ data: Array.from({ length: ensembles }, (_, i) => ({ id: 'e' + i, name: 'Band ' + i })) })),
      coverageCounts: vi.fn(() => of(counts)),
      coverageGaps: vi.fn(() => (failing ? throwError(() => new Error('500')) : of(gaps))),
      coverageRecommendations: vi.fn(() => of(recommendations)),
      nearCompleteSheets: vi.fn((_id: string, size: number) => of({ data: near.slice(0, size), totalCount: near.length })),
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        provideAuthStub(roles),
        { provide: EnsemblesApiService, useValue: api },
        { provide: MyAccessService, useValue: { conductorOf: signal(new Set(['e1'])) } },
        {
          provide: TranslationService,
          useValue: {
            t: (k: string, p?: object) => [k.replace('home.coverage.', ''), ...Object.values(p ?? {})].join(' '),
            version: signal(0),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(EnsembleCoverage);
    fixture.detectChanges();
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const text = (e: Element) => e.textContent!.replace(/\s+/g, ' ').trim();
    return {
      element,
      update: () => fixture.detectChanges(),
      find: (id: string) => element.querySelector<HTMLElement>(`[data-testid="${id}"]`),
      texts: (selector: string) => Array.from(element.querySelectorAll(selector), text),
    };
  }

  it('counts the pieces per status, with their share', () => {
    const { texts } = render({ total: 200, complete: 101, playable: 50, incomplete: 49 });

    expect(texts('.coverage-number')).toEqual(['200', '101 51 %', '50 25 %', '49 25 %']);
  });

  it('lists the voices that are missing, and what each alone would help', () => {
    const { texts, element } = render({ total: 200, incomplete: 200 }, [
      { voiceId: '1', voiceLabel: 'Drums', missingCount: 200, onlyGapCount: 0, withoutOptions: true },
      { voiceId: '2', voiceLabel: 'Tuba', missingCount: 50, onlyGapCount: 14, required: true },
      { voiceId: '3', voiceLabel: 'Horn', missingCount: 20, onlyGapCount: 1, required: true },
      { voiceId: '4', voiceLabel: 'Flute', missingCount: 0, onlyGapCount: 0 },
    ]);

    expect(texts('.coverage-gap')).toEqual([
      'DrumsmissingIn 200withoutOptions',
      'TubarequiredmissingIn 50 onlyGap 14',
      'HornrequiredmissingIn 20 onlyGapOne',
    ]);
    const bars = Array.from(element.querySelectorAll<HTMLElement>('.coverage-bar span'), (bar) => bar.style.width);
    expect(bars).toEqual(['100%', '25%', '10%']);
  });

  it('recommends the voices that help most, single ones and pairs in one order', () => {
    const voice = (voiceLabel: string) => ({ voiceId: voiceLabel, voiceLabel });
    const { texts } = render({ total: 9, incomplete: 9 }, [], [], undefined, 1, false, [
      { voices: [voice('Tuba')], playableCount: 5 },
      { voices: [voice('Horn')], playableCount: 1 },
      { voices: [voice('Horn'), voice('Tuba')], playableCount: 8 },
    ]);

    expect(texts('.coverage-recommended .coverage-row')).toEqual(['Horn + Tuba morePieces 8', 'Tuba morePieces 5', 'Horn morePiecesOne']);
  });

  it('recommends nothing when no voice would make a piece playable', () => {
    expect(render({ total: 9, complete: 9 }).find('coverage-recommendations')).toBeNull();
  });

  it('lists the pieces that lack one voice, more of them on request', () => {
    const { texts, find, update, element } = render({ total: 9, incomplete: 9 }, [], sheets(9));

    expect(texts('.coverage-sheet')).toHaveLength(6);
    expect(texts('.coverage-sheet')[0]).toBe('Piece 0Verdi · arr. SchmalzTuba');
    expect(element.querySelector('.coverage-sheet')!.getAttribute('href')).toBe('/sheets/s0');

    find('coverage-more')!.click();
    update();
    expect(texts('.coverage-sheet')).toHaveLength(9);
    expect(find('coverage-more')).toBeNull();
  });

  it('lists only the pieces that lack a picked voice, and all again', () => {
    const { texts, find, update, element } = render({ total: 9, incomplete: 9 }, [{ voiceId: '2', voiceLabel: 'Tuba', missingCount: 5, onlyGapCount: 4 }], sheets(9));
    const pick = element.querySelector<HTMLElement>('.coverage-pick')!;

    pick.click();
    update();
    expect(api['nearCompleteSheets'].mock.lastCall).toEqual(['e0', 6, '2']);
    expect(find('coverage-picked')!.textContent).toContain('nearVoice Tuba');
    expect(pick.getAttribute('aria-pressed')).toBe('true');

    find('coverage-more')!.click();
    update();
    expect(api['nearCompleteSheets'].mock.lastCall).toEqual(['e0', 26, '2']);

    find('coverage-picked')!.querySelector('button')!.click();
    update();
    expect(api['nearCompleteSheets'].mock.lastCall).toEqual(['e0', 6, undefined]);
    expect(find('coverage-picked')).toBeNull();
    expect(texts('.coverage-sheet')).toHaveLength(6);
  });

  it('says that an ensemble without voices has no coverage, and leads the librarian to them', () => {
    const { find } = render({ total: 0 });

    expect(find('coverage-counts')).toBeNull();
    expect(find('coverage-no-voices')!.querySelector('a')!.getAttribute('href')).toBe('/admin/ensembles/e0');
  });

  it('offers a conductor only the ensembles they conduct, and no way to its voices', () => {
    const { find } = render({ total: 0 }, [], [], [], 3);

    expect(api['coverageCounts'].mock.calls).toEqual([['e1']]);
    expect(find('coverage-ensemble')).toBeNull();
    expect(find('coverage-no-voices')!.querySelector('a')).toBeNull();
  });

  it('lets the librarian choose among several ensembles', () => {
    expect(render({ total: 0 }, [], [], undefined, 2).find('coverage-ensemble')).not.toBeNull();
  });

  it('leads the librarian without an ensemble to add one, and shows no numbers when loading fails', () => {
    const none = render({}, [], [], undefined, 0);
    expect(none.find('home-coverage')).toBeNull();
    expect(none.find('coverage-no-ensemble')!.querySelector('a')!.getAttribute('href')).toBe('/admin/ensembles');
    TestBed.resetTestingModule();

    expect(render({}, [], [], [], 0).find('coverage-no-ensemble')).toBeNull();
    TestBed.resetTestingModule();

    const { find } = render({ total: 5 }, [], [], undefined, 1, true);
    expect(find('home-coverage')).not.toBeNull();
    expect(find('coverage-counts')).toBeNull();
  });
});
