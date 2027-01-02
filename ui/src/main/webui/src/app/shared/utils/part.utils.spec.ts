import { preferredPartsLabel, repeatsPart } from './part.utils';

describe('repeatsPart', () => {
  const horn = { instrumentId: 'horn', label: '1.', clef: 'TREBLE' as const };

  it('reads labels as people do', () => {
    expect(repeatsPart({ instrumentId: 'horn', label: ' 1 ' }, horn)).toBe(true);
    expect(repeatsPart({ instrumentId: 'horn', label: 'SOLO' }, { instrumentId: 'horn', label: 'Solo' })).toBe(true);
    expect(repeatsPart({ instrumentId: 'horn', label: '' }, { instrumentId: 'horn' })).toBe(true);
    expect(repeatsPart({ instrumentId: 'horn', label: '2.' }, horn)).toBe(false);
    expect(repeatsPart({ instrumentId: 'tuba', label: '1.' }, horn)).toBe(false);
  });

  it('takes another clef for another part, but no clef for any', () => {
    expect(repeatsPart({ ...horn, clef: 'BASS' }, horn)).toBe(false);
    expect(repeatsPart({ ...horn, clef: null }, horn)).toBe(true);
  });
});

describe('preferredPartsLabel', () => {
  it('puts the order into words', () => {
    expect(preferredPartsLabel([2, 3, 1], 'else')).toBe('2., else 3., else 1.');
    expect(preferredPartsLabel([2], 'else')).toBe('2.');
  });

  it('is empty without a preference', () => {
    expect(preferredPartsLabel([], 'else')).toBe('');
    expect(preferredPartsLabel(undefined, 'else')).toBe('');
  });
});
