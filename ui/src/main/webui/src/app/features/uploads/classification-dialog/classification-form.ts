import { PersonPickerValue, personOf } from '../../../shared/components/person-picker/person-picker';
import {
  AttachmentType,
  ClassificationApplyRequest,
  ClassifiedField,
  Clef,
  Genre,
  InstrumentMatch,
  Instrumentation,
  NotationType,
  Person,
  SheetClassification,
  SheetMusicSearchResult,
} from '../../../model/datamodels';
import { partLabel, withPartLabel } from '../../../shared/utils/format.utils';
import { matchingParts } from '../../../shared/utils/matching-parts';

/**
 * The classification form's state, one value per step, and what follows from it: whether it is
 * complete and the request it sends. Plain functions, so the steps stay simple and this is
 * tested without a dialog.
 */

export type SheetMode = 'existing' | 'new';
export type PersonMode = 'none' | 'existing' | 'new';
/**
 * A part the existing sheet has (`part`), or a new one for an instrument of the catalogue
 * (`existing`) or a new instrument (`new`).
 */
export type PartMode = 'none' | 'part' | 'existing' | 'new';

export interface SheetChoice {
  mode: SheetMode;
  /** The search field's value: a sheet, or text typed but not chosen. */
  existing: SheetMusicSearchResult | string | null;
  title: string;
  subtitle: string;
  publisher: string;
  genre: Genre | null;
  year: number | null;
  edition: string;
  /** From the analysis only; the form has no field for it. */
  iswc: string;
}

export interface PersonChoice {
  mode: PersonMode;
  /** The picker's value: a person, or text typed but not chosen (which blocks Apply). */
  picked: PersonPickerValue;
  name: string;
}

export interface PartChoice {
  mode: PartMode;
  /** The sheet's part, for mode `part`; the fields below then only say what the scan showed. */
  partId: string | null;
  instrumentId: string | null;
  instrumentName: string;
  partLabel: string;
  clef: Clef | null;
  notation: NotationType | null;
  attachmentType: AttachmentType;
}

/** Added to the tags and notes the piece has. */
export interface NotesChoice {
  tags: string[];
  notes: string;
}

export interface ClassificationChoices {
  sheet: SheetChoice;
  composer: PersonChoice;
  arranger: PersonChoice;
  part: PartChoice;
  notes: NotesChoice;
}

export function emptyChoices(): ClassificationChoices {
  return {
    sheet: { mode: 'new', existing: null, title: '', subtitle: '', publisher: '', genre: null, year: null, edition: '', iswc: '' },
    composer: { mode: 'none', picked: null, name: '' },
    arranger: { mode: 'none', picked: null, name: '' },
    part: {
      mode: 'none',
      partId: null,
      instrumentId: null,
      instrumentName: '',
      partLabel: '',
      clef: null,
      notation: null,
      attachmentType: 'UNSPECIFIED',
    },
    notes: { tags: [], notes: '' },
  };
}

function suggestedPerson(id: string | undefined, matchedName: string | undefined, name: string | undefined): PersonChoice {
  if (id) return { mode: 'existing', picked: { id, name: matchedName ?? '' } as Person, name: '' };
  if (name) return { mode: 'new', picked: null, name };
  return { mode: 'none', picked: null, name: '' };
}

const sameTitle = (one: string | undefined, other: string | undefined): boolean =>
  !!one && one.trim().toLowerCase() === other?.trim().toLowerCase();

/** The form as the analysis suggests it. */
export function choicesFrom(c: SheetClassification): ClassificationChoices {
  const choices = emptyChoices();
  const s = c.suggested;
  if (!s) return choices;

  const candidates = c.sheetCandidates ?? [];
  // Several pieces of this title and nothing decides between them: the user picks one
  const severalOfThisTitle = candidates.filter((m) => sameTitle(m.title, s.title)).length > 1;
  const suggestedTitle = candidates.find((m) => m.id === s.sheetId)?.title ?? c.matchedSheetTitle ?? '';
  choices.sheet = {
    mode: s.sheetId || severalOfThisTitle ? 'existing' : 'new',
    existing: s.sheetId ? ({ id: s.sheetId, title: suggestedTitle } as SheetMusicSearchResult) : null,
    title: s.title ?? '',
    subtitle: s.subtitle ?? '',
    publisher: s.publisher ?? '',
    genre: (s.genre as Genre) ?? null,
    year: s.yearOfComposition ?? null,
    edition: s.edition ?? '',
    iswc: s.iswc ?? '',
  };
  choices.composer = suggestedPerson(s.composerId, c.composer, s.composerName);
  choices.arranger = suggestedPerson(s.arrangerId, c.arranger, s.arrangerName);

  const part = choices.part;
  if (s.instrumentId) {
    part.mode = 'existing';
    part.instrumentId = s.instrumentId;
  } else if (s.instrumentName) {
    part.mode = 'new';
    part.instrumentName = s.instrumentName;
  } else if (c.instrumentCandidates?.length) {
    // Several instruments match equally (e.g. the same name in other keys): the user picks one
    part.mode = 'existing';
  }
  part.partLabel = s.partLabel ?? '';
  part.clef = s.clef ?? null;
  part.notation = s.notationType ?? null;
  part.attachmentType = s.attachmentType ?? 'UNSPECIFIED';
  return choices;
}

/** What a field of the form holds, to tell whether it is still what the analysis filled in. */
const FIELD_VALUES: Record<ClassifiedField, (c: ClassificationChoices) => unknown> = {
  // For an existing piece, the title is what found it
  TITLE: ({ sheet }) => (sheet.mode === 'new' ? sheet.title : (chosenSheet(sheet)?.id ?? null)),
  SUBTITLE: ({ sheet }) => sheet.subtitle,
  PUBLISHER: ({ sheet }) => sheet.publisher,
  GENRE: ({ sheet }) => sheet.genre,
  YEAR_OF_COMPOSITION: ({ sheet }) => sheet.year,
  EDITION: ({ sheet }) => sheet.edition,
  COMPOSER: ({ composer }) => personValue(composer),
  ARRANGER: ({ arranger }) => personValue(arranger),
  INSTRUMENT: ({ part }) => (part.mode === 'none' ? null : (part.instrumentId ?? part.instrumentName)),
  PART_LABEL: ({ part }) => part.partLabel,
};

const personValue = (p: PersonChoice): string | undefined =>
  p.mode === 'none' ? undefined : p.mode === 'new' ? p.name : personOf(p.picked)?.id;

/** The fields the AI was unsure about and the user hasn't changed since: they need a look. */
export function fieldsToCheck(c: SheetClassification, now: ClassificationChoices): ReadonlySet<ClassifiedField> {
  const suggested = choicesFrom(c);
  return new Set(
    (c.uncertainFields ?? []).filter((field) => FIELD_VALUES[field](now) === FIELD_VALUES[field](suggested)),
  );
}

/** The sheet's parts that a new part for an instrument of the catalogue would repeat. */
export function repeatedParts(
  part: PartChoice,
  sheetParts: readonly Instrumentation[],
  candidates: readonly InstrumentMatch[],
): Instrumentation[] {
  if (part.mode !== 'existing') return [];
  // Without a chosen instrument, those the analysis found equally good
  const instrumentIds = part.instrumentId
    ? [part.instrumentId]
    : candidates.filter((c) => c.score === candidates[0].score).map((c) => c.id!);
  return matchingParts(sheetParts, { instrumentIds, label: part.partLabel, clef: part.clef });
}

/** Suggests the sheet's own part instead of a new one, if it has it; the user chooses among several. */
export function preferSheetPart(
  part: PartChoice,
  sheetParts: readonly Instrumentation[],
  candidates: readonly InstrumentMatch[],
): PartChoice {
  const found = repeatedParts(part, sheetParts, candidates);
  if (found.length === 0) return part;
  return { ...part, mode: 'part', partId: found.length === 1 ? found[0].id! : null };
}

/** Another sheet doesn't have the chosen part: back to a new one for what the scan showed. */
export function leaveSheetPart(part: PartChoice, candidates: readonly InstrumentMatch[]): PartChoice {
  if (part.mode !== 'part') return part;
  const mode = part.instrumentId || candidates.length > 0 ? 'existing' : 'none';
  return { ...part, mode, partId: null };
}

/** The existing sheet chosen in the search, if that's the mode. */
export function chosenSheet(sheet: SheetChoice): SheetMusicSearchResult | null {
  if (sheet.mode !== 'existing' || !sheet.existing || typeof sheet.existing === 'string') return null;
  return sheet.existing.id ? sheet.existing : null;
}

function personComplete(p: PersonChoice): boolean {
  if (p.mode === 'existing') return !!personOf(p.picked);
  return p.mode !== 'new' || !!p.name.trim();
}

function partComplete(p: PartChoice): boolean {
  if (p.mode === 'part') return !!p.partId;
  if (p.mode === 'existing') return !!p.instrumentId;
  return p.mode !== 'new' || !!p.instrumentName.trim();
}

/** Everything required is filled in. An existing piece keeps its composer and arranger: they don't count. */
export function choicesComplete(c: ClassificationChoices): boolean {
  if (c.sheet.mode === 'existing') return !!chosenSheet(c.sheet) && partComplete(c.part);
  return !!c.sheet.title.trim() && personComplete(c.composer) && personComplete(c.arranger) && partComplete(c.part);
}

function personInto(req: ClassificationApplyRequest, p: PersonChoice, role: 'composer' | 'arranger'): void {
  if (p.mode === 'existing') req[`${role}Id`] = personOf(p.picked)?.id;
  else if (p.mode === 'new') req[`${role}Name`] = p.name.trim();
}

export function applyRequest(c: ClassificationChoices): ClassificationApplyRequest {
  const req: ClassificationApplyRequest = {};
  const { sheet, part } = c;
  if (sheet.mode === 'existing') {
    req.sheetId = chosenSheet(sheet)?.id;
  } else {
    req.title = sheet.title.trim();
    if (sheet.subtitle.trim()) req.subtitle = sheet.subtitle.trim();
    if (sheet.publisher.trim()) req.publisher = sheet.publisher.trim();
    if (sheet.genre) req.genre = sheet.genre;
    if (sheet.year) req.yearOfComposition = sheet.year;
    if (sheet.edition.trim()) req.edition = sheet.edition.trim();
    if (sheet.iswc.trim()) req.iswc = sheet.iswc.trim();
    // An existing piece keeps its composer and arranger
    personInto(req, c.composer, 'composer');
    personInto(req, c.arranger, 'arranger');
  }

  if (part.mode === 'part') req.instrumentationId = part.partId ?? undefined;
  else if (part.mode === 'existing') req.instrumentId = part.instrumentId ?? undefined;
  else if (part.mode === 'new') req.instrumentName = part.instrumentName.trim();
  if (part.mode === 'existing' || part.mode === 'new') {
    if (part.partLabel.trim()) req.partLabel = part.partLabel.trim();
    if (part.clef) req.clef = part.clef;
    if (part.notation) req.notationType = part.notation;
  }
  req.attachmentType = part.attachmentType;
  if (c.notes.tags.length > 0) req.tags = c.notes.tags;
  if (c.notes.notes.trim()) req.notes = c.notes.notes.trim();
  return req;
}

/** The toast's line: "Title — Composer · Instrument · part"; `sheetParts` are the existing sheet's. */
export function applyDetail(
  c: ClassificationChoices,
  instrumentName: (id: string | null) => string,
  sheetParts: readonly Instrumentation[] = [],
): string {
  const { sheet, composer, part } = c;
  const parts = [sheet.mode === 'existing' ? (chosenSheet(sheet)?.title ?? '') : sheet.title.trim()];
  const composerName =
    sheet.mode !== 'new' ? null : composer.mode === 'existing' ? (personOf(composer.picked)?.name ?? null) : composer.mode === 'new' ? composer.name : null;
  if (composerName) parts.push(`— ${composerName}`);
  if (part.mode === 'part') {
    const chosen = sheetParts.find((p) => p.id === part.partId);
    if (chosen) parts.push(`· ${partLabel(chosen)}`);
  } else if (part.mode !== 'none') {
    const name = part.mode === 'existing' ? instrumentName(part.instrumentId) : part.instrumentName;
    if (name) parts.push(`· ${withPartLabel(name, part.partLabel)}`);
  }
  return parts.join(' ');
}
