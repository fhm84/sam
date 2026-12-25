import { Clef, Instrumentation } from '../../../model/datamodels';
import { matchingParts } from './matching-parts';

const part = (id: string, instrument: string, partLabel?: string, clef?: Clef) =>
  ({ id, instrument: { id: instrument, name: instrument }, partLabel, clef }) as Instrumentation;

describe('matchingParts', () => {
  const parts = [
    part('f1', 'horn-f', '1.', 'TREBLE'),
    part('f2', 'horn-f', '2.', 'TREBLE'),
    part('t1', 'trumpet', '1.'),
    part('ts', 'trumpet', '1. Solo'),
    part('oboe', 'oboe'),
    part('b-treble', 'baritone', '1.', 'TREBLE'),
    part('b-bass', 'baritone', '1.', 'BASS'),
  ];
  const match = (instrumentIds: string | string[], label = '', clef: Clef | null = null) =>
    matchingParts(parts, { instrumentIds: [instrumentIds].flat(), label, clef }).map((p) => p.id);

  it('finds the part by its number, however the scan spells it', () => {
    for (const label of ['2.', '2', '2. Horn', 'Horn in F 2', '2nd Horn']) expect(match('horn-f', label)).toEqual(['f2']);
  });

  it('prefers the label that says more', () => {
    expect(match('trumpet', '1. Solo Trumpet in Bb')).toEqual(['ts']);
    expect(match('trumpet', '1. Trumpet')).toEqual(['t1']);
  });

  it('finds nothing for a number, instrument or clef the sheet lacks', () => {
    expect(match('horn-f', '3.')).toEqual([]);
    expect(match('oboe', '2.')).toEqual([]);
    expect(match('tuba', '1.')).toEqual([]);
    expect(match('horn-f', '1.', 'BASS')).toEqual([]);
  });

  it('leaves the choice open when several fit', () => {
    expect(match('horn-f', '1. + 2. Horn')).toEqual(['f1', 'f2']);
    expect(match('horn-f')).toEqual(['f1', 'f2']);
    expect(match('horn-f', 'Horn in F')).toEqual(['f1', 'f2']);
    expect(match('baritone', '1.')).toEqual(['b-treble', 'b-bass']);
  });

  it('takes the only part of the instrument when the scan has no number', () => {
    expect(match('oboe', 'Oboe')).toEqual(['oboe']);
  });

  it('decides by the clef, if both name one', () => {
    expect(match('baritone', '1.', 'BASS')).toEqual(['b-bass']);
    expect(match('trumpet', '1.', 'TREBLE')).toEqual(['t1']);
  });

  it('looks at every instrument that fits equally well', () => {
    expect(match(['horn-bb', 'horn-eb', 'horn-f'], '2.')).toEqual(['f2']);
    expect(match([], '2.')).toEqual([]);
  });
});
