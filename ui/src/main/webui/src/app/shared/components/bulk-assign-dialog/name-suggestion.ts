import { Clef, Instrument, Instrumentation, InstrumentTransposing } from '../../../model/datamodels';
import { matchingParts } from '../../utils/matching-parts';
import { SHEET_ITSELF, Suggestion } from './assign-rows';

/**
 * Suggests where a document belongs from its file name ("March - Horn 2 in F.pdf"): the sheet's
 * parts are compared by instrument (name or alias), key, number and clef.
 */

/** German and English names of the keys; "B" is B♭, as in German parts. */
const KEYS: Record<string, InstrumentTransposing> = {
  c: 'C',
  d: 'D',
  f: 'F',
  g: 'G',
  a: 'A',
  b: 'Bb',
  bb: 'Bb',
  eb: 'Eb',
  es: 'Eb',
  ab: 'Ab',
  as: 'Ab',
  db: 'Db',
  des: 'Db',
};

const CLEF_NAMES: Record<string, Clef> = {
  violinschlussel: 'TREBLE',
  trebleclef: 'TREBLE',
  tc: 'TREBLE',
  bassschlussel: 'BASS',
  bassclef: 'BASS',
  bc: 'BASS',
};

const SCORES = new Set(['partitur', 'direktion', 'particell', 'score', 'fullscore', 'conductor']);
const AND = new Set(['+', '&', ',', 'und', 'u', 'and']);
/** Words beside the instrument that say nothing about the part. */
const FILLERS = new Set(['stimme', 'part', 'nr', 'no', 'st', 'nd', 'rd', 'th']);
/** Longest instrument name in words ("Kleine Trommel", "Bass Clarinet in Bb"). */
const MAX_NAME_WORDS = 5;
/** Stands where the sheet's title was, so that words before and after it don't become neighbours. */
const GAP = '|';

/** Without accents, case and the spellings that differ: "Flügelhorn", "Fluegelhorn"; "Saxophon", "Saxofon". */
const fold = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .replace(/([aou])e/g, '$1')
    .replace(/ph/g, 'f')
    .replace(/[^\p{L}\p{N}+&,|]/gu, '');

/** "Horn2_inF" as `Horn`, `2`, `in`, `F`, with the signs that join numbers. */
const wordsOf = (text: string): string[] =>
  text.normalize('NFC').replace(/♭/g, 'b').match(/\p{Lu}?\p{Ll}+|\p{Lu}+(?!\p{Ll})|\d+|[+&,]/gu) ?? [];

/** Without the extension and the "(2)" of a second download. */
const baseName = (filename: string): string => filename.replace(/\.\p{L}[\p{L}\p{N}]{1,3}$/u, '').replace(/\s*\(\d+\)\s*$/, '');

function withoutTitle(words: string[], title: string): string[] {
  const wanted = wordsOf(title).map(fold);
  if (wanted.length === 0) return words;
  const at = words.findIndex((_, i) => wanted.every((word, j) => fold(words[i + j] ?? '') === word));
  return at < 0 ? words : [...words.slice(0, at), GAP, ...words.slice(at + wanted.length)];
}

/** An instrument name found in the words `from` to before `to`. */
interface Found {
  from: number;
  to: number;
  instruments: Instrument[];
}

/** What stands beside an instrument name. */
interface Beside {
  numbers: string[];
  /** The numbers are joined by "+" or "und": the document holds all these parts. */
  joined: boolean;
  key: InstrumentTransposing | null;
}

function namesOf(instruments: readonly Instrument[]): Map<string, Instrument[]> {
  const names = new Map<string, Instrument[]>();
  for (const instrument of instruments) {
    for (const name of new Set([instrument.name, instrument.displayName, ...(instrument.aliases ?? [])].map((n) => fold(n ?? '')))) {
      if (name) names.set(name, [...(names.get(name) ?? []), instrument]);
    }
  }
  return names;
}

/** Reads on from the instrument name in one direction, until a word that doesn't belong to the part. */
function beside(words: readonly string[], start: number, step: 1 | -1): Beside {
  const result: Beside = { numbers: [], joined: false, key: null };
  let and = false;
  for (let i = start; i >= 0 && i < words.length; i += step) {
    const word = fold(words[i]);
    if (/^\d+$/.test(word)) {
      const number = String(Number(word));
      // "03 Horn" is the third file, and 1985 a year
      if (number === '0' || number.length > 1 || (step < 0 && word.length > 1)) break;
      if (and && result.numbers.length > 0) result.joined = true;
      if (!result.numbers.includes(number)) result.numbers.push(number);
      and = false;
    } else if (AND.has(word)) {
      and = true;
    } else if (word === 'in' || word === 'flat' || word === 'solo' || word in CLEF_NAMES || FILLERS.has(word)) {
      continue;
    } else {
      // "E flat": the E alone is no key
      const flat = word.length === 1 && fold(words[i + 1] ?? '') === 'flat';
      const key = flat ? `${word}b` : word;
      if (result.key || !(key in KEYS)) break;
      result.key = KEYS[key];
    }
  }
  return result;
}

interface Match {
  parts: Instrumentation[];
  /** All of `parts` are meant, not one of them. */
  all: boolean;
  /** Nothing speaks against the match. */
  sure: boolean;
  newPart: Suggestion['newPart'];
}

function match(words: string[], found: Found, clef: Clef | null, parts: readonly Instrumentation[]): Match {
  const after = beside(words, found.to, 1);
  const before = beside(words, found.from - 1, -1);
  const { numbers, joined } = after.numbers.length > 0 ? after : before;
  const key = after.key ?? before.key;
  const inKey = found.instruments.filter((i) => i.transposition === key);
  const instruments = inKey.length > 0 ? inKey : found.instruments;
  const sure = !key || inKey.length > 0;
  const instrumentIds = instruments.map((i) => i.id!);

  // The other words may be in a part's label ("Solo"); other numbers mean something else
  const others = words.filter((word, i) => (i < found.from || i >= found.to) && !/^\d+$/.test(word));
  const partsFor = (wanted: string[]) =>
    matchingParts(parts, { instrumentIds, label: [...wanted, ...others].join(' '), clef });

  if (joined) {
    const each = [...numbers].sort().map((n) => partsFor([n]));
    return { parts: [...new Set(each.flat())], all: each.every((p) => p.length === 1), sure, newPart: null };
  }
  const fitting = partsFor(numbers);
  if (fitting.length > 0) return { parts: fitting, all: false, sure, newPart: null };

  const ofInstrument = parts.filter((p) => instrumentIds.includes(p.instrument.id!));
  // "Oboe 1" where the sheet just has "Oboe" is hardly a second part
  if (ofInstrument.length > 0 && ofInstrument.every((p) => !p.partLabel)) {
    return { parts: ofInstrument, all: false, sure: false, newPart: null };
  }
  // The key is missing: the horns of a sheet are usually all in the same one
  const used = new Set(instrumentIds.length > 1 ? ofInstrument.map((p) => p.instrument.id!) : instrumentIds);
  if (used.size !== 1 || numbers.length > 1) return { parts: [], all: false, sure, newPart: null };
  const solo = others.some((word) => fold(word) === 'solo') ? 'Solo' : '';
  const label = [numbers.length > 0 ? `${numbers[0]}.` : '', solo].filter(Boolean).join(' ');
  return {
    parts: [],
    all: false,
    sure: false,
    newPart: { instrumentId: [...used][0], partLabel: label || undefined, clef: clef ?? undefined },
  };
}

function suggest(words: string[], parts: readonly Instrumentation[], names: Map<string, Instrument[]>): Suggestion | null {
  const found: Found[] = [];
  let clef: Clef | null = null;
  // The longest name first: "Bass Klarinette" is no bass
  for (let from = 0; from < words.length; ) {
    let to = Math.min(words.length, from + MAX_NAME_WORDS);
    for (; to > from; to--) {
      const name = fold(words.slice(from, to).join(''));
      const instruments = names.get(name);
      if (instruments) found.push({ from, to, instruments });
      else if (name in CLEF_NAMES) {
        clef = CLEF_NAMES[name];
        words = [...words.slice(0, from), name, ...words.slice(to)];
        to = from + 1;
      } else continue;
      break;
    }
    from = Math.max(to, from + 1);
  }

  const matches = found.map((f) => match(words, f, clef, parts));
  const fitting = [...new Set(matches.flatMap((m) => m.parts))];
  const [only] = matches;
  const sure = matches.length === 1 && only.sure;
  const base: Suggestion = { source: 'name', targets: [], newPart: null, choices: [], sure };

  if (fitting.length === 1 || (matches.length === 1 && only.all && fitting.length > 0)) {
    return { ...base, targets: fitting.map((p) => p.id!) };
  }
  if (fitting.length > 1) return { ...base, choices: fitting, sure: false };
  // A score belongs to the sheet itself, unless it has a part for it
  if (words.some((word) => SCORES.has(fold(word)))) return { ...base, targets: [SHEET_ITSELF], sure: false };
  return matches.length === 1 && only.newPart ? { ...base, newPart: only.newPart, sure: false } : null;
}

/** `null` if the name says nothing about the part, or too little. */
export function suggestFromName(
  filename: string,
  sheetTitle: string,
  parts: readonly Instrumentation[],
  catalogue: readonly Instrument[],
): Suggestion | null {
  const known = new Map([...parts.map((p) => p.instrument), ...catalogue].map((i) => [i.id, i]));
  const names = namesOf([...known.values()]);
  const words = wordsOf(baseName(filename));
  // The title may name an instrument ("Trompetenecho"), or be all there is in the name
  const rest = withoutTitle(words, sheetTitle);
  return suggest(rest, parts, names) ?? (rest === words ? null : suggest(words, parts, names));
}
