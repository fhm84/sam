import { Clef, Instrument, Instrumentation, InstrumentTransposing } from '../../../model/datamodels';
import { SHEET_ITSELF } from './assign-rows';
import { suggestFromName } from './name-suggestion';

const instrument = (id: string, name: string, transposition: InstrumentTransposing, aliases: string[] = []): Instrument => ({
  id,
  name,
  transposition,
  aliases,
});
const CATALOGUE = [
  instrument('horn-bb', 'Horn', 'Bb'),
  instrument('horn-eb', 'Horn', 'Eb'),
  instrument('horn-f', 'Horn', 'F', ['French Horn']),
  instrument('flugel', 'Flügelhorn', 'Bb', ['Flgh']),
  instrument('tenor', 'Tenorhorn', 'Bb'),
  instrument('bariton-c', 'Bariton', 'C'),
  instrument('bariton-bb', 'Bariton', 'Bb'),
  instrument('trp-bb', 'Trompete', 'Bb', ['Trumpet']),
  instrument('trp-c', 'Trompete', 'C'),
  instrument('bass-bb', 'Bass', 'Bb'),
  instrument('bass-eb', 'Bass', 'Eb'),
  instrument('bass-klar', 'Bass-Klarinette', 'Bb'),
  instrument('klar-bb', 'Klarinette', 'Bb'),
  instrument('klar-eb', 'Klarinette', 'Eb'),
  instrument('alt-sax', 'Alt-Saxophon', 'Eb'),
  instrument('oboe', 'Oboe', 'C'),
  instrument('tuba', 'Tuba', 'F'),
  instrument('gr-trommel', 'Große Trommel', 'C'),
  instrument('partitur', 'Partitur', 'C'),
];
const part = (id: string, instrumentId: string, partLabel?: string, clef?: Clef) =>
  ({ id, partLabel, clef, instrument: CATALOGUE.find((i) => i.id === instrumentId)! }) as Instrumentation;
const PARTS = [
  part('h1', 'horn-f', '1.'),
  part('h2', 'horn-f', '2.'),
  part('f1', 'flugel', '1.'),
  part('f2', 'flugel', '2.'),
  part('t1', 'tenor', '1.'),
  part('t2', 'tenor', '2.'),
  part('tr1', 'trp-bb', '1.'),
  part('tr-solo', 'trp-bb', 'Solo'),
  part('bar-tc', 'bariton-bb', undefined, 'TREBLE'),
  part('bar-bc', 'bariton-bb', undefined, 'BASS'),
  part('b-bb', 'bass-bb'),
  part('b-eb', 'bass-eb'),
  part('k-bb', 'klar-bb', '1.'),
  part('k-eb', 'klar-eb'),
  part('bk', 'bass-klar'),
  part('sax', 'alt-sax', '1.'),
  part('ob', 'oboe'),
  part('trommel', 'gr-trommel'),
];

describe('suggestFromName', () => {
  const suggestion = (name: string, title = 'Kirchweih-Polka', parts = PARTS) =>
    suggestFromName(name, title, parts, CATALOGUE);

  it.each([
    ['Horn 2 in F.pdf', 'h2'],
    ['Kirchweih-Polka - Tenorhorn in B 2..pdf', 't2'],
    ['Kirchweih-Polka_Horn2.pdf', 'h2'],
    ['kirchweih polka 1. horn.PDF', 'h1'],
    ['2. Stimme Horn F.pdf', 'h2'],
    ['Horn 1 (2).pdf', 'h1'],
    ['03 Flügelhorn 1.pdf', 'f1'],
    ['3 Fluegelhorn 1.pdf', 'f1'],
    // As macOS stores it, the accent as a character of its own
    ['Flu\u0308gelhorn 2.pdf', 'f2'],
    ['Flgh 2.pdf', 'f2'],
    ['1st Trumpet in Bb.pdf', 'tr1'],
    ['Trompete Solo.pdf', 'tr-solo'],
    ['B-flat Trumpet 1.pdf', 'tr1'],
    ['TrompeteB1.pdf', 'tr1'],
    ['Altsaxofon 1.pdf', 'sax'],
    ['Alt Saxophon Es 1.pdf', 'sax'],
    ['Bass Klarinette.pdf', 'bk'],
    ['Es-Klarinette.pdf', 'k-eb'],
    ['Klarinette in E flat.pdf', 'k-eb'],
    ['E-flat Klarinette.pdf', 'k-eb'],
    ['Klarinette in B flat 1.pdf', 'k-bb'],
    ['Alt-Saxophon in E flat 1.pdf', 'sax'],
    ['Bass in Es.pdf', 'b-eb'],
    ['B♭ Bass.pdf', 'b-bb'],
    ['Bariton Bassschlüssel.pdf', 'bar-bc'],
    ['Bariton in B TC.pdf', 'bar-tc'],
    ['Oboe_1985.pdf', 'ob'],
    ['Grosse Trommel.pdf', 'trommel'],
  ])('finds the part in "%s"', (name, id) => {
    expect(suggestion(name)).toEqual({ source: 'name', targets: [id], newPart: null, choices: [], sure: true });
  });

  it.each([
    ['Horn.pdf', ['h1', 'h2']],
    ['Horn 1-2.pdf', ['h1', 'h2']],
    ['Bass.pdf', ['b-bb', 'b-eb']],
    ['Oboe und Horn 1.pdf', ['h1', 'ob']],
  ])('leaves the choice open for "%s"', (name, ids) => {
    const found = suggestion(name)!;
    expect(found.targets).toEqual([]);
    expect(found.choices.map((p) => p.id).sort()).toEqual([...ids].sort());
  });

  it.each(['Horn 1+2.pdf', '1. und 2. Horn.pdf', 'Horn 1 & 2 in F.pdf'])('takes both parts for "%s"', (name) => {
    expect(suggestion(name)).toMatchObject({ targets: ['h1', 'h2'], sure: true });
  });

  it('reads the sheet\'s title only if nothing else is there', () => {
    expect(suggestion('Trompetenecho - Horn 1.pdf', 'Trompetenecho')?.targets).toEqual(['h1']);
    expect(suggestion('Tenorhorn 1 - Horn 2.pdf', 'Tenorhorn 1')).toMatchObject({ targets: ['h2'], sure: true });
    expect(suggestion('Oboe.pdf', 'Oboe')?.targets).toEqual(['ob']);
  });

  it('marks a match that the key speaks against', () => {
    expect(suggestion('Oboe in F.pdf')).toMatchObject({ targets: ['ob'], sure: false });
    expect(suggestion('Oboe 1.pdf')).toMatchObject({ targets: ['ob'], sure: false });
  });

  it('suggests a new part for one the sheet lacks', () => {
    expect(suggestion('Horn 3.pdf')).toMatchObject({ targets: [], newPart: { instrumentId: 'horn-f', partLabel: '3.' }, sure: false });
    expect(suggestion('Horn 2 in Es.pdf')?.newPart).toMatchObject({ instrumentId: 'horn-eb', partLabel: '2.' });
    expect(suggestion('Horn in E flat 2.pdf')?.newPart).toMatchObject({ instrumentId: 'horn-eb', partLabel: '2.' });
    expect(suggestion('Tuba.pdf')?.newPart).toEqual({ instrumentId: 'tuba', partLabel: undefined, clef: undefined });
    const onlyBb = PARTS.filter((p) => p.id === 'k-bb');
    expect(suggestion('Klarinette in E flat.pdf', '', onlyBb)).toMatchObject({ targets: [], newPart: { instrumentId: 'klar-eb' }, sure: false });
    // Which of the horns, if there is none yet?
    expect(suggestion('Horn 1.pdf', '', [])).toBeNull();
  });

  it('puts a score on the sheet itself, unless it has a part for it', () => {
    expect(suggestion('Partitur.pdf')).toMatchObject({ targets: [SHEET_ITSELF], newPart: null });
    expect(suggestion('Full Score.pdf')).toMatchObject({ targets: [SHEET_ITSELF] });
    expect(suggestion('Partitur.pdf', '', [part('p', 'partitur')])).toMatchObject({ targets: ['p'], sure: true });
  });

  it.each(['scan_0012.pdf', 'IMG_20261224.jpg', 'Kirchweih-Polka.pdf', '1.pdf', ''])('says nothing about "%s"', (name) => {
    expect(suggestion(name)).toBeNull();
  });
});
