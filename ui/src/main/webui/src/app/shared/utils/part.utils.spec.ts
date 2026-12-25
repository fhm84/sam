import { repeatsPart } from './part.utils';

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
