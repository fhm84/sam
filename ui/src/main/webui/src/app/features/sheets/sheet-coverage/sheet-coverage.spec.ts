import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { MyAccessService } from '../../../core/auth/my-access.service';
import { TranslationService } from '../../../core/translation.service';
import { CoverageResult } from '../../../model/datamodels';
import { SheetCoverage } from './sheet-coverage';

const BAND: CoverageResult = { ensembleId: 'band', ensembleName: 'Band', status: 'COMPLETE', coverageScore: 0.9, details: [] };
const QUINTET: CoverageResult = { ensembleId: 'quintet', ensembleName: 'Quintet', status: 'PLAYABLE', coverageScore: 0.8, details: [] };
const YOUTH: CoverageResult = {
  ensembleId: 'youth',
  ensembleName: 'Youth band',
  status: 'INCOMPLETE',
  coverageScore: 0.42,
  details: [
    { voiceId: '1', voiceLabel: 'Tuba', required: true, missingRequired: true },
    { voiceId: '2', voiceLabel: 'Flute', score: 1 },
    { voiceId: '3', voiceLabel: 'Horn', required: true, missingRequired: true },
  ],
};

describe('SheetCoverage', () => {
  function render(results: CoverageResult[], ensembleId: string | null = null, conductorOf: string[] = []) {
    TestBed.configureTestingModule({
      providers: [
        { provide: TranslationService, useValue: { t: (k: string, p?: object) => [k, ...Object.values(p ?? {})].join(' '), version: signal(0) } },
        { provide: MyAccessService, useValue: { conductorOf: signal(new Set(conductorOf)) } },
      ],
    });
    const fixture = TestBed.createComponent(SheetCoverage);
    fixture.componentRef.setInput('results', results);
    fixture.componentRef.setInput('ensembleId', ensembleId);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return {
      fixture,
      el,
      shown: () => el.querySelector('.coverage-summary-name')!.textContent,
      reason: () => el.querySelector('.coverage-reason')?.textContent,
      choices: () => [...el.querySelectorAll<HTMLButtonElement>('.coverage-ensemble')],
    };
  }

  it('starts with the ensemble chosen in the list, else one the user conducts, else the best covered', () => {
    expect(render([BAND, QUINTET, YOUTH], 'youth', ['quintet']).shown()).toBe('Youth band');
    TestBed.resetTestingModule();
    expect(render([BAND, QUINTET, YOUTH], null, ['quintet']).shown()).toBe('Quintet');
    TestBed.resetTestingModule();
    expect(render([BAND, QUINTET, YOUTH], 'gone').shown()).toBe('Band');
  });

  it('shows the ensembles side by side, and the one picked in detail, also after a reload', () => {
    const { fixture, choices, shown } = render([BAND, QUINTET, YOUTH]);
    expect(choices().map((c) => c.textContent!.replace(/\s+/g, ' ').trim())).toEqual(['Band 90%', 'Quintet 80%', 'Youth band 42%']);

    choices()[2].click();
    fixture.detectChanges();
    expect(shown()).toBe('Youth band');
    expect(choices().map((c) => c.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'true']);

    fixture.componentRef.setInput('results', [{ ...YOUTH, coverageScore: 0.95 }, BAND]);
    fixture.detectChanges();
    expect(shown()).toBe('Youth band');
  });

  it('offers no choice with a single ensemble', () => {
    expect(render([BAND]).choices()).toEqual([]);
  });

  it('says what is missing, or what complete takes', () => {
    expect(render([YOUTH]).reason()).toBe('sheets.coverage.missing Tuba, Horn');
    TestBed.resetTestingModule();
    expect(render([QUINTET]).reason()).toBe('sheets.coverage.playableHint');
    TestBed.resetTestingModule();
    expect(render([BAND]).reason()).toBeUndefined();
  });
});
