import { bestMatches } from './best-match.utils';

describe('bestMatches', () => {
  const search = (query: string, ...names: string[]) => bestMatches(names, query, (name) => [name]);

  it('puts the name itself first, then its beginning, a word and the rest', () => {
    expect(
      search('horn', 'Alt-Horn (Eb)', 'Bass-Flügelhorn (Bb)', 'Horn (Eb)', 'Horn (F)', 'Hornquartett', 'Oboe (C)'),
    ).toEqual(['Horn (Eb)', 'Horn (F)', 'Hornquartett', 'Alt-Horn (Eb)', 'Bass-Flügelhorn (Bb)']);
    expect(search('bass', 'Bass-Posaune (Bb)', 'E-Bass (C)', 'Kontrabass (C)', 'Bass (F)')).toEqual([
      'Bass (F)',
      'Bass-Posaune (Bb)',
      'E-Bass (C)',
      'Kontrabass (C)',
    ]);
  });

  it('finds a name by its transposition too, and a label that says more', () => {
    expect(search('trompete (b', 'Bass-Trompete (Bb)', 'Trompete (Bb)', 'Trompete (C)')).toEqual([
      'Trompete (Bb)',
      'Bass-Trompete (Bb)',
    ]);
    expect(search('horn', 'Hornquartett · 9 Stücke', 'Horn · 1 Stück')[0]).toBe('Horn · 1 Stück');
  });

  it('finds a part by its name typed without the dot', () => {
    expect(search('horn (f) 2', 'Horn (F) · 1.', 'Horn (F) · 2.')).toEqual(['Horn (F) · 2.']);
    expect(search('horn (f) · 2', 'Horn (F) · 1.', 'Horn (F) · 2.')).toEqual(['Horn (F) · 2.']);
  });

  it('ignores case, accents and spaces around', () => {
    expect(search(' FLUGEL ', 'Flügelhorn (Bb)', 'Flöte (C)')).toEqual(['Flügelhorn (Bb)']);
    expect(search('große', 'Große Trommel (C)')).toEqual(['Große Trommel (C)']);
  });

  it('counts a word later in the name, and takes special characters as they are', () => {
    expect(search('horn', 'Tenorhorn', 'Flügelhorn oder Horn')).toEqual(['Flügelhorn oder Horn', 'Tenorhorn']);
    expect(search('.', 'Horn')).toEqual([]);
  });

  it('keeps everything in order without a query', () => {
    expect(search('  ', 'Tuba', 'Horn')).toEqual(['Tuba', 'Horn']);
  });

  it('counts other texts, after a name that fits as well', () => {
    const items = [
      { name: 'Alt-Horn', aliases: ['Tenor Horn'] },
      { name: 'Mellophon', aliases: ['Waldhorn'] },
      { name: 'Horn', aliases: ['Waldhorn'] },
      { name: 'Waldhorn', aliases: undefined },
    ];
    const names = (query: string) =>
      bestMatches(items, query, (i) => [i.name, ...(i.aliases ?? [])]).map((i) => i.name);
    expect(names('waldhorn')).toEqual(['Waldhorn', 'Mellophon', 'Horn']);
    expect(names('tenor')).toEqual(['Alt-Horn']);
  });
});
