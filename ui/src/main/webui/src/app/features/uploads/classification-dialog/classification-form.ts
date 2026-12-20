import { PersonPickerValue, personOf } from '../../../shared/components/person-picker/person-picker';
import {
  AttachmentType,
  ClassificationApplyRequest,
  Clef,
  Genre,
  NotationType,
  Person,
  SheetClassification,
  SheetMusicSearchResult,
} from '../../../model/datamodels';

/**
 * The classification form's state, one value per step, and what follows from it: whether it is
 * complete and the request it sends. Plain functions, so the steps stay simple and this is
 * tested without a dialog.
 */

export type SheetMode = 'existing' | 'new';
export type PersonMode = 'none' | 'existing' | 'new';
export type PartMode = 'none' | 'existing' | 'new';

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
  instrumentId: string | null;
  instrumentName: string;
  partLabel: string;
  clef: Clef | null;
  notation: NotationType | null;
  attachmentType: AttachmentType;
}

export interface ClassificationChoices {
  sheet: SheetChoice;
  composer: PersonChoice;
  arranger: PersonChoice;
  part: PartChoice;
}

export function emptyChoices(): ClassificationChoices {
  return {
    sheet: { mode: 'new', existing: null, title: '', subtitle: '', publisher: '', genre: null, year: null, edition: '', iswc: '' },
    composer: { mode: 'none', picked: null, name: '' },
    arranger: { mode: 'none', picked: null, name: '' },
    part: {
      mode: 'none',
      instrumentId: null,
      instrumentName: '',
      partLabel: '',
      clef: null,
      notation: null,
      attachmentType: 'UNSPECIFIED',
    },
  };
}

function suggestedPerson(id: string | undefined, matchedName: string | undefined, name: string | undefined): PersonChoice {
  if (id) return { mode: 'existing', picked: { id, name: matchedName ?? '' } as Person, name: '' };
  if (name) return { mode: 'new', picked: null, name };
  return { mode: 'none', picked: null, name: '' };
}

/** The form as the analysis suggests it. */
export function choicesFrom(c: SheetClassification): ClassificationChoices {
  const choices = emptyChoices();
  const s = c.suggested;
  if (!s) return choices;

  choices.sheet = {
    mode: s.sheetId ? 'existing' : 'new',
    existing: s.sheetId ? ({ id: s.sheetId, title: c.matchedSheetTitle ?? '' } as SheetMusicSearchResult) : null,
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

  if (part.mode === 'existing') req.instrumentId = part.instrumentId ?? undefined;
  else if (part.mode === 'new') req.instrumentName = part.instrumentName.trim();
  if (part.mode !== 'none') {
    if (part.partLabel.trim()) req.partLabel = part.partLabel.trim();
    if (part.clef) req.clef = part.clef;
    if (part.notation) req.notationType = part.notation;
  }
  req.attachmentType = part.attachmentType;
  return req;
}

/** The toast's line: "Title — Composer · Instrument (part)". */
export function applyDetail(c: ClassificationChoices, instrumentName: (id: string | null) => string): string {
  const { sheet, composer, part } = c;
  const parts = [sheet.mode === 'existing' ? (chosenSheet(sheet)?.title ?? '') : sheet.title.trim()];
  const composerName =
    sheet.mode !== 'new' ? null : composer.mode === 'existing' ? (personOf(composer.picked)?.name ?? null) : composer.mode === 'new' ? composer.name : null;
  if (composerName) parts.push(`— ${composerName}`);
  if (part.mode !== 'none') {
    const name = part.mode === 'existing' ? instrumentName(part.instrumentId) : part.instrumentName;
    if (name) parts.push(`· ${name}${part.partLabel ? ` (${part.partLabel})` : ''}`);
  }
  return parts.join(' ');
}
