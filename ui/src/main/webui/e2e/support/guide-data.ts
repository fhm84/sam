/**
 * The example data the user guide shows: a band "Musikverein Musterstadt" with the member
 * "Max Muster" (Tenorhorn in B), whose login is the dev user `musician1`; a released setlist for
 * the next spring concert and a folder of new pieces to try out, its "Zum Anspielen" collection.
 * Pieces and composers are made up; every Tenorhorn part gets a one-page PDF.
 *
 * For the guides of the librarian and the conductor the band also has voices (so its pieces have a
 * coverage, a few with gaps) and the conductor "Clara Takt", whose login `conductor1` exists only
 * during the run. What those two walks create themselves is listed here too, to be removed again.
 *
 * Everything is found by name, so `removeGuideData` also clears what an aborted run left behind.
 */
import { SamApi, createPocketIdUser, deletePocketIdUser, pocketIdUser } from './dev-stack';

export const ENSEMBLE = 'Musikverein Musterstadt';
export const MEMBER = 'Max Muster';
export const SETLIST = 'Frühjahrskonzert';
export const TRIAL = 'Neue Stücke zum Anspielen';
/** Where the printed Tenorhorn parts are. */
export const LOCATION = 'Schrank A / Fach 3';
export const CONDUCTOR = 'Clara Takt';
export const CONDUCTOR_LOGIN = 'conductor1';
/** Created by the librarian's walk. */
export const NEW_PIECE = 'Herbstlaub-Polka';
export const NEW_SETLIST = 'Sommerfest';
export const SUBSTITUTE = 'Anton Aushilfe';
/** Its scans: the file names say which part it is, but for the last one, which stays unassigned. */
export const SCANS = ['Tenorhorn 1', 'Tenorhorn 2', 'Klarinette 1', 'Tuba'].map((part) => `${NEW_PIECE} ${part}.pdf`);
export const UPLOADS = [`${NEW_PIECE} Trompete 1.pdf`, `${NEW_PIECE} Flügelhorn 1.pdf`, 'Scan Musterstadt 12.pdf'];
/** Created by the conductor's walk. */
export const DRAFT = 'Herbstkonzert';
const MUSICIAN_LOGIN = 'musician1';
const INSTRUMENT = 'TENORHORN_BB';

interface Piece {
  title: string;
  composer: string;
  genre: 'POLKA' | 'WALTZ' | 'MARCH';
  /** Tenorhorn parts; every piece also has parts of the band's other voices, which are not the member's. */
  tenorhorn: string[];
  /** Instruments of the band this piece has no part for, i.e. its gaps. */
  lacks?: string[];
}

const SETLIST_PIECES: Piece[] = [
  { title: 'Frühlingserwachen', composer: 'Hans Beispiel', genre: 'POLKA', tenorhorn: ['1.', '2.', '3.'] },
  { title: 'Am Dorfbrunnen', composer: 'Maria Muster', genre: 'WALTZ', tenorhorn: ['1.', '2.'] },
  { title: 'Festlicher Einzug', composer: 'Karl Probe', genre: 'MARCH', tenorhorn: ['1.', '2.', '3.'] },
  { title: 'Abendstimmung', composer: 'Maria Muster', genre: 'WALTZ', tenorhorn: ['1.'], lacks: ['TUBA_C'] },
  { title: 'Musterstädter Marsch', composer: 'Hans Beispiel', genre: 'MARCH', tenorhorn: ['1.', '2.', '3.'] },
  { title: 'Sonnenschein-Polka', composer: 'Karl Probe', genre: 'POLKA', tenorhorn: ['1.', '2.'] },
];
const INTERVAL_AFTER = 'Festlicher Einzug';
const TRIAL_PIECES: Piece[] = [
  { title: 'Lindenblüten-Walzer', composer: 'Maria Muster', genre: 'WALTZ', tenorhorn: ['1.', '2.'] },
  { title: 'Kirchweih-Polka', composer: 'Hans Beispiel', genre: 'POLKA', tenorhorn: ['1.', '2.', '3.'] },
  { title: 'Gruß an die Heimat', composer: 'Karl Probe', genre: 'MARCH', tenorhorn: ['1.'], lacks: ['TUBA_C', 'FLUEGELHORN_BB'] },
];
const COMPOSERS = ['Hans Beispiel', 'Maria Muster', 'Karl Probe'];

/** Instruments the data needs, created when the dev database has no instrument catalogue yet. */
const INSTRUMENTS = [
  { id: INSTRUMENT, name: 'Tenorhorn', transposition: 'Bb', family: 'BRASS', defaultClef: 'TREBLE' },
  { id: 'KLARINETTE_BB', name: 'Klarinette', transposition: 'Bb', family: 'WOODWIND', defaultClef: 'TREBLE' },
  { id: 'FLUEGELHORN_BB', name: 'Flügelhorn', transposition: 'Bb', family: 'BRASS', defaultClef: 'TREBLE' },
  { id: 'TROMPETE_BB', name: 'Trompete', transposition: 'Bb', family: 'BRASS', defaultClef: 'TREBLE' },
  { id: 'TUBA_C', name: 'Tuba', transposition: 'C', family: 'BRASS', defaultClef: 'BASS' },
];

/** The band's voices, all but the trumpet's required; a Flügelhorn may stand in for the trumpet. */
const VOICES = [
  { label: 'Klarinette', required: true, instruments: ['KLARINETTE_BB'] },
  { label: 'Flügelhorn', required: true, instruments: ['FLUEGELHORN_BB'] },
  { label: 'Trompete', required: false, instruments: ['TROMPETE_BB', 'FLUEGELHORN_BB'] },
  { label: 'Tenorhorn', required: true, instruments: [INSTRUMENT] },
  { label: 'Tuba', required: true, instruments: ['TUBA_C'] },
];

interface Page<T> {
  data: T[];
}
interface Named {
  id: string;
  name: string;
}

/**
 * A fresh copy of the example data before each walk, as the dev admin: the walks change it, and
 * none should depend on what another one left. The global setup provides the token.
 */
export async function resetGuideData(): Promise<void> {
  const api = await SamApi.create(process.env['SAM_E2E_ADMIN_TOKEN']!);
  try {
    await removeGuideData(api);
    await createGuideData(api);
  } finally {
    await api.dispose();
  }
}

export async function removeGuideData(api: SamApi): Promise<void> {
  for (const name of [SETLIST, TRIAL, NEW_SETLIST, DRAFT]) {
    for (const c of await named(api, 'sheet-collections', name)) await api.delete(`sheet-collections/${c.id}`);
  }
  for (const name of [MEMBER, CONDUCTOR, SUBSTITUTE]) {
    for (const m of await named(api, 'members', name)) await api.delete(`members/${m.id}`);
  }
  await deletePocketIdUser(CONDUCTOR_LOGIN);
  for (const e of await named(api, 'ensembles', ENSEMBLE)) await api.delete(`ensembles/${e.id}`);
  for (const title of [...SETLIST_PIECES, ...TRIAL_PIECES].map((p) => p.title).concat(NEW_PIECE)) {
    const found = await api.get<Page<{ id: string; title: string }>>('sheets', { title, size: 50 });
    for (const s of found.data.filter((s) => s.title === title)) await api.delete(`sheets/${s.id}`);
  }
  // Deleting a piece sends its files back to the uploads
  const files = [...SETLIST_PIECES, ...TRIAL_PIECES].flatMap((p) => p.tenorhorn.map((label) => `${partName(p.title, label)}.pdf`));
  for (const filename of [...files, ...SCANS, ...UPLOADS]) {
    const found = await api.get<Page<{ id: string; filename: string }>>('documents/unlinked', { q: filename, size: 50 });
    for (const d of found.data.filter((d) => d.filename === filename)) await api.delete(`documents/${d.id}`);
  }
  for (const name of COMPOSERS) {
    for (const p of await named(api, 'persons', name)) await api.delete(`persons/${p.id}`);
  }
}

async function createGuideData(api: SamApi): Promise<void> {
  for (const instrument of INSTRUMENTS) {
    if (!(await api.find(`instruments/${instrument.id}`))) await api.post('instruments', instrument);
  }

  const ensemble = await api.post<Named>('ensembles', { name: ENSEMBLE, description: 'Beispiel für die Anleitung' });
  const member = await api.post<Named>('members', {
    name: MEMBER,
    status: 'ACTIVE',
    instruments: [{ instrumentId: INSTRUMENT, primary: true }],
  });
  await api.put(`members/${member.id}/user/${(await pocketIdUser(MUSICIAN_LOGIN)).id}`);
  await api.post(`ensembles/${ensemble.id}/members`, { memberId: member.id, instrumentId: INSTRUMENT, role: 'MEMBER' });
  const conductor = await api.post<Named>('members', { name: CONDUCTOR, status: 'ACTIVE' });
  await api.put(`members/${conductor.id}/user/${(await createPocketIdUser(CONDUCTOR_LOGIN, 'Conductor')).id}`);
  await api.post(`ensembles/${ensemble.id}/members`, { memberId: conductor.id, role: 'CONDUCTOR' });

  // Before the pieces: a piece's coverage is worked out as its parts are saved
  for (const { label, required, instruments } of VOICES) {
    const voice = await api.post<Named>(`ensembles/${ensemble.id}/voices`, { label, required, weight: 1, minCount: 1, targetCount: 1 });
    for (const [i, instrumentId] of instruments.entries()) {
      const option = i === 0 ? { type: 'PRIMARY', factor: 1 } : { type: 'ALTERNATE', factor: 0.8 };
      await api.post(`ensembles/${ensemble.id}/voices/${voice.id}/options`, { instrumentId, ...option });
    }
  }

  await collection(api, ensemble.id, SETLIST, 'SETLIST', SETLIST_PIECES, {
    date: nextSpringConcert(),
    startTime: '19:30',
    venue: 'Stadthalle Musterstadt',
    changeover: 'PT1M',
  });
  const trial = await collection(api, ensemble.id, TRIAL, 'FOLDER', TRIAL_PIECES);

  // The folder is the ensemble's "Zum Anspielen" collection on the members' start page
  const saved = await api.get<Record<string, unknown>>(`ensembles/${ensemble.id}`);
  await api.put(`ensembles/${ensemble.id}`, { ...saved, trialCollectionId: trial });
}

async function collection(
  api: SamApi,
  ensembleId: string,
  name: string,
  type: 'SETLIST' | 'FOLDER',
  pieces: Piece[],
  extra: { date?: string; startTime?: string; venue?: string; changeover?: string } = {},
): Promise<string> {
  const created = await api.post<Named>('sheet-collections', {
    name,
    type,
    ...extra,
    visibility: 'WHOLE_ENSEMBLE',
    ensembleId,
  });
  for (const piece of pieces) {
    const sheetId = await sheet(api, piece);
    await api.post(`sheet-collections/${created.id}/items`, { type: 'SHEET', sheetId });
    if (piece.title === INTERVAL_AFTER) {
      await api.post(`sheet-collections/${created.id}/items`, { type: 'TEXT', textContent: 'Pause', duration: 'PT20M' });
    }
  }
  return created.id;
}

async function sheet(api: SamApi, piece: Piece): Promise<string> {
  const created = await api.post<Named>('sheets', {
    title: piece.title,
    composer: { name: piece.composer },
    genre: piece.genre,
    style: 'TRADITIONAL',
    duration: 'PT4M30S',
  });
  await api.post(`sheets/${created.id}/instrumentations/bulk`, [
    ...piece.tenorhorn.map((partLabel) => ({ instrumentId: INSTRUMENT, partLabel, clef: 'TREBLE', physicalLocation: LOCATION })),
    ...['1.', '2.'].map((partLabel) => ({ instrumentId: 'KLARINETTE_BB', partLabel, clef: 'TREBLE' })),
    ...[
      { instrumentId: 'FLUEGELHORN_BB', partLabel: '1.', clef: 'TREBLE' },
      { instrumentId: 'FLUEGELHORN_BB', partLabel: '2.', clef: 'TREBLE' },
      { instrumentId: 'TROMPETE_BB', partLabel: '1.', clef: 'TREBLE' },
      { instrumentId: 'TUBA_C', clef: 'BASS' },
    ].filter((part) => !piece.lacks?.includes(part.instrumentId)),
  ]);
  const parts = await api.get<{ id: string; partLabel?: string; instrument?: { id: string } }[]>(
    `sheets/${created.id}/instrumentations`,
  );
  for (const part of parts.filter((p) => p.instrument?.id === INSTRUMENT)) {
    const label = partName(piece.title, part.partLabel ?? '');
    await api.upload(`sheets/${created.id}/instrumentations/${part.id}/documents`, `${label}.pdf`, pdf(label));
  }
  return created.id;
}

/** Names a Tenorhorn part's PDF, and is its one line of text. */
function partName(title: string, partLabel: string): string {
  return `${title} - Tenorhorn in B ${partLabel}`.trim();
}

async function named(api: SamApi, path: string, name: string): Promise<Named[]> {
  const found = await api.get<Page<Named>>(path, { name, size: 50 });
  return found.data.filter((item) => item.name === name);
}

/** The last Saturday of April ahead (next year's once this year's is less than a month away). */
function nextSpringConcert(): string {
  const soon = new Date(Date.now() + 30 * 24 * 3600 * 1000);
  let year = soon.getFullYear();
  if (lastSaturdayOfApril(year) < soon) year++;
  const d = lastSaturdayOfApril(year);
  return `${d.getFullYear()}-04-${String(d.getDate()).padStart(2, '0')}`;
}

function lastSaturdayOfApril(year: number): Date {
  const d = new Date(year, 3, 30);
  d.setDate(30 - ((d.getDay() + 1) % 7));
  return d;
}

/** A one-page PDF with a line of text (Helvetica): enough to open, print and merge. */
export function pdf(text: string): Buffer {
  const line = text.replace(/[()\\]/g, '');
  const content = Buffer.from(`BT /F1 28 Tf 72 720 Td (${line}) Tj ET`, 'latin1');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${content.length} >>\nstream\n${content.toString('latin1')}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
  ];
  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((obj, i) => {
    offsets.push(Buffer.byteLength(out, 'latin1'));
    out += `${i + 1} 0 obj\n${obj}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out, 'latin1');
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  out += offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('');
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}
