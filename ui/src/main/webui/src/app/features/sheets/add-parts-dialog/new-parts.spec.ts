import { Instrumentation } from '../../../model/datamodels';
import { newParts, PartsRow, splitLabels } from './new-parts';

const row = (id: number, instrumentId: string | null, labels: string, clef: PartsRow['clef'] = null): PartsRow => ({
  id,
  instrumentId,
  labels,
  clef,
});
const part = (instrument: string, partLabel?: string, clef?: Instrumentation['clef']) =>
  ({ id: 'x', instrument: { id: instrument, name: instrument }, partLabel, clef }) as Instrumentation;
const labels = (parts: ReturnType<typeof newParts>) =>
  [...parts.values()].flat().map((p) => p.label + (p.problem ? `:${p.problem}` : ''));

describe('splitLabels', () => {
  it('splits at commas and semicolons and skips gaps', () => {
    expect(splitLabels('1., 2.;3., ')).toEqual(['1.', '2.', '3.']);
    expect(splitLabels('1. Solo')).toEqual(['1. Solo']);
  });

  it('stands for one part without a label when empty', () => {
    expect(splitLabels('  ')).toEqual(['']);
  });
});

describe('newParts', () => {
  it('makes a part of every label, and none of a row without an instrument', () => {
    const parts = newParts([row(1, 'horn', '1., 2.'), row(2, 'oboe', ''), row(3, null, '1.')], []);
    expect(parts.get(1)).toEqual([
      { instrumentId: 'horn', label: '1.', clef: null },
      { instrumentId: 'horn', label: '2.', clef: null },
    ]);
    expect(parts.get(2)).toEqual([{ instrumentId: 'oboe', label: '', clef: null }]);
    expect(parts.has(3)).toBe(false);
  });

  it('marks parts the sheet has, however the label is spelled', () => {
    const existing = [part('horn', '1.'), part('horn', 'Solo'), part('oboe')];
    expect(labels(newParts([row(1, 'horn', '1, 2., solo'), row(2, 'oboe', '')], existing))).toEqual([
      '1:exists',
      '2.',
      'solo:exists',
      ':exists',
    ]);
    expect(labels(newParts([row(1, 'tuba', '1.')], existing))).toEqual(['1.']);
  });

  it('marks parts named twice, in one row or in two', () => {
    expect(labels(newParts([row(1, 'horn', '1., 1.'), row(2, 'horn', '1., 2.')], []))).toEqual([
      '1.',
      '1.:repeated',
      '1.:repeated',
      '2.',
    ]);
  });

  it('takes the same part in another clef as a part of its own', () => {
    const existing = [part('tenorhorn', '1.', 'TREBLE')];
    expect(labels(newParts([row(1, 'tenorhorn', '1.', 'BASS')], existing))).toEqual(['1.']);
    expect(labels(newParts([row(1, 'tenorhorn', '1.', 'TREBLE')], existing))).toEqual(['1.:exists']);
    expect(labels(newParts([row(1, 'tenorhorn', '1.')], existing))).toEqual(['1.:exists']);
  });
});
