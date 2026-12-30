import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';

import { TranslationService } from '../../core/translation.service';
import { SheetMusic, VoiceCoverageDetail } from '../../model/datamodels';
import { SheetBaseData } from './sheet-base-data/sheet-base-data';
import { percent, SheetCoverageVoices } from './sheet-coverage-voices/sheet-coverage-voices';
import { SheetLegal } from './sheet-legal/sheet-legal';
import { SheetNotes } from './sheet-notes/sheet-notes';

/** The rendered panel for `inputs`, with translation keys as texts. */
function render<T>(component: Type<T>, inputs: Record<string, unknown>) {
  TestBed.configureTestingModule({
    providers: [provideNoopAnimations(), { provide: TranslationService, useValue: { t: (k: string) => k } }],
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
        'Flute 1.',
        'sheets.coverage.voices.none',
        'sheets.coverage.voices.withoutOptions',
        'Trumpet (Bb) 1., sheets.coverage.voices.standIn',
        'sheets.coverage.voices.tooFew',
      ]);
    });

    it('percent rounds a fraction and treats a missing value as 0', () => {
      expect(percent(0.5)).toBe('50%');
      expect(percent(1)).toBe('100%');
      expect(percent(undefined)).toBe('0%');
    });
  });
});
