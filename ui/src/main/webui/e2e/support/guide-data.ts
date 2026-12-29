/**
 * The example data the user guide shows: a band "Musikverein Musterstadt" with the member
 * "Max Muster" (Tenorhorn in B), whose login is the dev user `musician1`; a released setlist for
 * the next spring concert and a folder of new pieces to try out, its "Zum Anspielen" collection.
 * Pieces and composers are made up; every Tenorhorn part gets a one-page PDF.
 *
 * Everything is found by name, so `removeGuideData` also clears what an aborted run left behind.
 */
import { SamApi, pocketIdUser } from './dev-stack';

export const ENSEMBLE = 'Musikverein Musterstadt';
export const MEMBER = 'Max Muster';
export const SETLIST = 'Frühjahrskonzert';
export const TRIAL = 'Neue Stücke zum Anspielen';
/** Where the printed Tenorhorn parts are. */
export const LOCATION = 'Schrank A / Fach 3';
const MUSICIAN_LOGIN = 'musician1';
const INSTRUMENT = 'TENORHORN_BB';

interface Piece {
  title: string;
  composer: string;
  genre: 'POLKA' | 'WALTZ' | 'MARCH';
  /** Tenorhorn parts; every piece also has two clarinet parts, which are not the member's. */
  tenorhorn: string[];
}

const SETLIST_PIECES: Piece[] = [
  { title: 'Frühlingserwachen', composer: 'Hans Beispiel', genre: 'POLKA', tenorhorn: ['1.', '2.', '3.'] },
  { title: 'Am Dorfbrunnen', composer: 'Maria Muster', genre: 'WALTZ', tenorhorn: ['1.', '2.'] },
  { title: 'Festlicher Einzug', composer: 'Karl Probe', genre: 'MARCH', tenorhorn: ['1.', '2.', '3.'] },
  { title: 'Abendstimmung', composer: 'Maria Muster', genre: 'WALTZ', tenorhorn: ['1.'] },
  { title: 'Musterstädter Marsch', composer: 'Hans Beispiel', genre: 'MARCH', tenorhorn: ['1.', '2.', '3.'] },
  { title: 'Sonnenschein-Polka', composer: 'Karl Probe', genre: 'POLKA', tenorhorn: ['1.', '2.'] },
];
const INTERVAL_AFTER = 'Festlicher Einzug';
const TRIAL_PIECES: Piece[] = [
  { title: 'Lindenblüten-Walzer', composer: 'Maria Muster', genre: 'WALTZ', tenorhorn: ['1.', '2.'] },
  { title: 'Kirchweih-Polka', composer: 'Hans Beispiel', genre: 'POLKA', tenorhorn: ['1.', '2.', '3.'] },
  { title: 'Gruß an die Heimat', composer: 'Karl Probe', genre: 'MARCH', tenorhorn: ['1.'] },
];
const COMPOSERS = ['Hans Beispiel', 'Maria Muster', 'Karl Probe'];

/** Instruments the data needs, created when the dev database has no instrument catalogue yet. */
const INSTRUMENTS = [
  { id: INSTRUMENT, name: 'Tenorhorn', transposition: 'Bb', family: 'BRASS', defaultClef: 'TREBLE' },
  { id: 'KLARINETTE_BB', name: 'Klarinette', transposition: 'Bb', family: 'WOODWIND', defaultClef: 'TREBLE' },
];

interface Page<T> {
  data: T[];
}
interface Named {
  id: string;
  name: string;
}

export async function removeGuideData(api: SamApi): Promise<void> {
  for (const name of [SETLIST, TRIAL]) {
    for (const c of await named(api, 'sheet-collections', name)) await api.delete(`sheet-collections/${c.id}`);
  }
  for (const m of await named(api, 'members', MEMBER)) await api.delete(`members/${m.id}`);
  for (const e of await named(api, 'ensembles', ENSEMBLE)) await api.delete(`ensembles/${e.id}`);
  for (const piece of [...SETLIST_PIECES, ...TRIAL_PIECES]) {
    const found = await api.get<Page<{ id: string; title: string }>>('sheets', { title: piece.title, size: 50 });
    for (const s of found.data.filter((s) => s.title === piece.title)) await api.delete(`sheets/${s.id}`);
  }
  for (const name of COMPOSERS) {
    for (const p of await named(api, 'persons', name)) await api.delete(`persons/${p.id}`);
  }
}

export async function createGuideData(api: SamApi): Promise<void> {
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
  ]);
  const parts = await api.get<{ id: string; partLabel?: string; instrument?: { id: string } }[]>(
    `sheets/${created.id}/instrumentations`,
  );
  for (const part of parts.filter((p) => p.instrument?.id === INSTRUMENT)) {
    const label = `${piece.title} - Tenorhorn in B ${part.partLabel ?? ''}`.trim();
    await api.upload(`sheets/${created.id}/instrumentations/${part.id}/documents`, `${label}.pdf`, pdf(label));
  }
  return created.id;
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
function pdf(text: string): Buffer {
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
