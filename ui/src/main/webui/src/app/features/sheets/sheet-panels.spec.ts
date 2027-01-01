import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';

import { TranslationService } from '../../core/translation.service';
import { SheetMusic, VoiceCoverageDetail } from '../../model/datamodels';
import { SheetBaseData } from './sheet-base-data/sheet-base-data';
import { percent, SheetCoverageVoices } from './sheet-coverage-voices/sheet-coverage-voices';
import { SheetLegal } from './sheet-legal/sheet-legal';
import { SheetNotes } from './sheet-notes/sheet-notes';

/** The rendered panel for `inputs`, with translation keys as texts. */
function render<T>(component: Type<T>, inputs: Record<string, unknown>) {
  TestBed.configureTestingModule({
    providers: [provideNoopAnimations(), provideRouter([]), { provide: TranslationService, useValue: { t: (k: string, p?: object) => [k, ...Object.values(p ?? {})].join(' '), formatLocale: () => 'de-DE' } }],
  });
  const fixture = TestBed.createComponent(component);
  for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  return { el, labels: () => [...el.querySelectorAll('.detail-label')].map((l) => l.textContent!.trim()) };
}

describe('sheet panels', () => {
  describe('SheetBaseData', () => {
    const sheet = { id: 's1', title: 'March', composer: { name: 'Sousa' }, difficultyLevel: 3, tags: ['parade', 'march'] } as SheetMusic;

    it('shows the fields that are set and leaves the others out', () => {
      const { el, labels } = render(SheetBaseData, { sheet });
      expect(labels()).toEqual(['sheets.detail.composer', 'sheets.detail.difficulty', 'sheets.detail.tags']);
      expect(el.textContent).toContain('Sousa');
      expect(el.textContent).toContain('sheets.difficultyLevels.MEDIUM');
      expect(el.textContent).toContain('#parade');
    });

    it('names the last performance, and how often it was played when more than once', () => {
      const gala = { collectionId: 'c1', name: 'Gala', date: '2026-06-14', times: 1 };
      const one = render(SheetBaseData, { sheet, performances: [gala] }).el.querySelector('[data-testid="last-played"]')!;
      expect(one.textContent).toContain('14.06.2026');
      expect(one.textContent).toContain('Gala');
      expect(one.querySelector('a')!.getAttribute('href')).toBe('/collections/c1');
      expect(one.textContent).not.toContain('sheets.detail.timesPlayed');
      TestBed.resetTestingModule();
      const more = render(SheetBaseData, { sheet, performances: [gala, { ...gala, name: 'Serenade', date: '2024-05-01', times: 2 }] }).el;
      expect(more.querySelector('[data-testid="last-played"]')!.textContent).toContain('sheets.detail.timesPlayed 3');
      expect(more.textContent).not.toContain('Serenade');
    });

    it('uses three columns only when wide', () => {
      expect(render(SheetBaseData, { sheet }).el.querySelector('.detail-meta-wide')).toBeNull();
      TestBed.resetTestingModule();
      expect(render(SheetBaseData, { sheet, wide: true }).el.querySelector('.detail-meta-wide')).not.toBeNull();
    });

    it('leaves a difficulty out of range without a translation key', () => {
      const { el } = render(SheetBaseData, { sheet: { ...sheet, difficultyLevel: 7 } });
      expect(el.textContent).toContain('sheets.difficultyLevels.');
      expect(el.textContent).not.toContain('undefined');
    });
  });

  describe('SheetNotes', () => {
    it('shows the notes, or a hint when there are none', () => {
      expect(render(SheetNotes, { sheet: { additionalNotes: 'Play softly' } }).el.textContent).toContain('Play softly');
      TestBed.resetTestingModule();
      expect(render(SheetNotes, { sheet: {} }).el.textContent).toContain('sheets.detail.noNotes');
    });
  });

  describe('SheetLegal', () => {
    it('shows the fields that are set', () => {
      const { el, labels } = render(SheetLegal, { sheet: { edition: '2nd', rightsStatus: 'LICENSED' }, wide: true });
      expect(labels()).toContain('sheets.detail.edition');
      expect(labels()).not.toContain('sheets.detail.source');
      expect(el.textContent).toContain('2nd');
      expect(el.querySelector('.detail-meta-wide')).not.toBeNull();
    });
  });

  describe('SheetCoverageVoices', () => {
    const details = [
      { voiceId: 'v1', voiceLabel: 'Trumpet 1', required: true, missingRequired: true, score: 1 },
      { voiceId: 'v2', voiceLabel: 'Flute', score: 0.85, matches: [{ instrument: 'Flute', partLabel: '1.', optionType: 'PRIMARY' }] },
      { voiceId: 'v3', voiceLabel: 'Oboe', score: 0.5 },
      { voiceId: 'v4', voiceLabel: 'Tuba', score: 0, withoutOptions: true },
    ] as VoiceCoverageDetail[];

    it('shows each voice with an icon for its coverage, missing required ones marked', () => {
      const { el } = render(SheetCoverageVoices, { details });
      const icons = [...el.querySelectorAll('.coverage-voice-row > i')].map((i) => i.className.split(' ').slice(0, 2).join(' '));
      expect(icons).toEqual(['pi pi-times-circle', 'pi pi-check-circle', 'pi pi-minus-circle', 'pi pi-circle']);
      expect(el.querySelector('.coverage-voice-row.is-missing')!.textContent).toContain('✗');
      expect(el.textContent).toContain('85%');
    });

    it('names the parts that cover a voice, or says why none does', () => {
      const trumpet = { instrument: 'Trumpet (Bb)', partLabel: '1.', optionType: 'PRIMARY' };
      const flugelhorn = { instrument: 'Flugelhorn (Bb)', optionType: 'ALTERNATE' };
      const { el } = render(SheetCoverageVoices, {
        details: [
          ...details,
          { voiceId: 'v5', voiceLabel: 'Trumpet 2', score: 1, matches: [trumpet, flugelhorn] },
          { voiceId: 'v6', voiceLabel: 'Horn', missingRequired: true, minCount: 4, matches: [trumpet] },
        ],
      });
      expect([...el.querySelectorAll('.coverage-voice-expl')].map((e) => e.textContent!.trim())).toEqual([
        'sheets.coverage.voices.none',
        'Flute · 1.',
        'sheets.coverage.voices.none',
        'sheets.coverage.voices.withoutOptions',
        'Trumpet (Bb) · 1., Flugelhorn (Bb) (sheets.coverage.voices.standIn)',
        'sheets.coverage.voices.tooFew Trumpet (Bb) · 1. 4',
      ]);
    });

    it('says why a part counts less, and in what condition its paper is', () => {
      const voices = 'sheets.coverage.voices.';
      const { el } = render(SheetCoverageVoices, {
        details: [
          {
            voiceId: 'v1',
            voiceLabel: 'Tenor horn',
            score: 0.9,
            matches: [
              { instrument: 'Trombone', optionType: 'FALLBACK', substituteFactor: 0.85, notationFactor: 0.7, condition: 'WORN' },
              { instrument: 'Tenor horn', optionType: 'PRIMARY', substituteFactor: 0.9, notationFactor: 1, condition: 'GOOD' },
            ],
          },
        ] as VoiceCoverageDetail[],
      });
      expect(el.querySelector('.coverage-voice-expl')!.textContent!.trim()).toBe(
        `Trombone (${voices}standInCounts 85%; ${voices}notation 70%; ${voices}condition.WORN), Tenor horn (${voices}counts 90%)`,
      );
    });

    it('warns about a lost part only when it has no scan or PDF either', () => {
      const lost = (partId: string) => ({ partId, instrument: 'Tuba', partLabel: partId, optionType: 'PRIMARY', condition: 'LOST' });
      const { el } = render(SheetCoverageVoices, {
        details: [{ voiceId: 'v1', voiceLabel: 'Tuba', score: 1, matches: ['1.', '2.', '3.', '4.'].map(lost) }],
        parts: [
          { id: '1.' },
          { id: '2.', attachments: [{ mimeType: 'audio/mpeg' }] },
          { id: '3.', attachments: [{ mimeType: 'application/pdf' }] },
          { id: '4.', attachments: [{ mimeType: 'image/tiff' }] },
        ],
      });
      expect([...el.querySelectorAll('.coverage-voice-lost')].map((e) => e.textContent!.trim())).toEqual([
        'sheets.coverage.voices.lostWithoutFile Tuba · 1.',
        'sheets.coverage.voices.lostWithoutFile Tuba · 2.',
      ]);
      const lostNote = '(sheets.coverage.voices.condition.LOST)';
      expect(el.querySelector('.coverage-voice-expl')!.textContent!.trim()).toBe(`Tuba · 1., Tuba · 2., Tuba · 3. ${lostNote}, Tuba · 4. ${lostNote}`);
    });

    it('percent rounds a fraction and treats a missing value as 0', () => {
      expect(percent(0.5)).toBe('50%');
      expect(percent(1)).toBe('100%');
      expect(percent(undefined)).toBe('0%');
    });
  });
});
