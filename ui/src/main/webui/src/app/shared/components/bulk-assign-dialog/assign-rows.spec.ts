import { DocumentDownload, Instrumentation, SheetClassification } from '../../../model/datamodels';
import {
  assignRequest,
  AssignRow,
  rowProblem,
  rowsFor,
  SHEET_ITSELF,
  suggestFromAnalysis,
  Suggestion,
  typeOf,
  withoutTargets,
  withSuggestion,
} from './assign-rows';

const doc = (id: string, filename = id) => ({ id, filename }) as DocumentDownload;
const row = (values: Partial<AssignRow>): AssignRow => ({ doc: doc('d'), targets: [], newPart: null, type: null, suggestion: null, ...values });
const PARTS = [{ id: 'p1', instrument: { id: 'horn', name: 'Horn' }, partLabel: '1.', clef: 'TREBLE' }] as Instrumentation[];

describe('assign rows', () => {
  it('sorts the documents by name, numbers in order', () => {
    const rows = rowsFor([doc('a', 'Horn 10.pdf'), doc('b', 'horn 2.pdf'), doc('c', 'Flöte.pdf')]);
    expect(rows.map((r) => r.doc.id)).toEqual(['c', 'b', 'a']);
  });

  it('knows what a row still lacks', () => {
    expect(rowProblem(row({}), PARTS)).toBe('noTarget');
    expect(rowProblem(row({ targets: ['p1'] }), PARTS)).toBeNull();
    expect(rowProblem(row({ targets: ['p1'], newPart: { instrumentId: '' } }), PARTS)).toBe('noInstrument');
    expect(rowProblem(row({ newPart: { instrumentId: 'horn', partLabel: '1' } }), PARTS)).toBe('exists');
    expect(rowProblem(row({ newPart: { instrumentId: 'horn', partLabel: '2' } }), PARTS)).toBeNull();
  });

  it('takes a PDF or picture for parts only as a part, unless the user says otherwise', () => {
    const pdf = { ...doc('d'), mimeType: 'application/pdf' };
    expect(typeOf(row({ doc: pdf }))).toBeNull();
    expect(typeOf(row({ doc: pdf, targets: ['p1', 'p2'] }))).toBe('PART');
    expect(typeOf(row({ doc: pdf, newPart: { instrumentId: 'horn' } }))).toBe('PART');
    expect(typeOf(row({ doc: { ...pdf, mimeType: 'image/png' }, targets: ['p1'] }))).toBe('PART');
    expect(typeOf(row({ doc: { ...pdf, mimeType: 'audio/mpeg' }, targets: ['p1'] }))).toBeNull();
    expect(typeOf(row({ doc: pdf, targets: [SHEET_ITSELF, 'p1'] }))).toBeNull();
    expect(typeOf(row({ doc: pdf, targets: ['p1'], type: 'UNSPECIFIED' }))).toBe('UNSPECIFIED');
    expect(assignRequest('s1', [row({ doc: pdf, targets: ['p1'] })]).documents![0].attachmentType).toBe('PART');
  });

  it('fills in a suggestion only where the user has chosen nothing', () => {
    const suggestion: Suggestion = { source: 'name', targets: ['p1'], newPart: null, choices: [], sure: true };
    expect(withSuggestion(row({}), suggestion)).toMatchObject({ targets: ['p1'], suggestion });
    const own = [row({ targets: ['p2'] }), row({ newPart: { instrumentId: '' } })];
    expect(own.map((r) => withSuggestion(r, suggestion))).toEqual(own);
    expect(withSuggestion(row({}), null)).toEqual(row({}));
  });

  it('for another sheet, drops the targets and suggested parts but not the user\'s own', () => {
    const newPart = { instrumentId: 'horn' };
    const suggestion: Suggestion = { source: 'name', targets: [], newPart, choices: [], sure: false };
    expect(withoutTargets(row({ newPart, suggestion, type: 'PART' }))).toEqual(row({ type: 'PART' }));
    expect(withoutTargets(row({ newPart, targets: ['p1'] }))).toEqual(row({ newPart }));
  });

  it('turns the analysis of a document into a suggestion to check', () => {
    const analysis = (suggested: object, candidates: object[] = [{ id: 'horn', score: 1 }]) =>
      ({ suggested, instrumentCandidates: candidates }) as SheetClassification;
    expect(suggestFromAnalysis(analysis({ instrumentId: 'horn', partLabel: '1. Horn in F' }), PARTS)).toMatchObject({
      source: 'ai',
      targets: ['p1'],
      newPart: null,
      sure: false,
    });
    expect(suggestFromAnalysis(analysis({ instrumentId: 'horn', partLabel: '2.' }), PARTS)).toMatchObject({
      targets: [],
      newPart: { instrumentId: 'horn', partLabel: '2.' },
    });
    const two = [...PARTS, { ...PARTS[0], id: 'p2', partLabel: '2.' }];
    expect(suggestFromAnalysis(analysis({ instrumentId: 'horn' }), two)?.choices.map((p) => p.id)).toEqual(['p1', 'p2']);
    // An instrument the catalogue doesn't have, and none at all
    expect(suggestFromAnalysis(analysis({ instrumentName: 'Ophicleide' }, []), PARTS)).toBeNull();
    expect(suggestFromAnalysis(analysis({}, []), PARTS)).toBeNull();
  });

  it('sends each document with its places, and one spelling for the same new part', () => {
    const request = assignRequest('s1', [
      row({ doc: doc('d1'), targets: [SHEET_ITSELF, 'p1'], type: 'PART' }),
      row({ doc: doc('d2'), newPart: { instrumentId: 'horn', partLabel: ' 3. ' } }),
      row({ doc: doc('d3'), newPart: { instrumentId: 'horn', partLabel: '3' } }),
    ]);
    expect(request).toEqual({
      sheetId: 's1',
      documents: [
        { documentId: 'd1', sheetLevel: true, instrumentationIds: ['p1'], attachmentType: 'PART' },
        { documentId: 'd2', sheetLevel: false, instrumentationIds: [], newInstrumentation: { instrumentId: 'horn', partLabel: '3.' } },
        { documentId: 'd3', sheetLevel: false, instrumentationIds: [], newInstrumentation: { instrumentId: 'horn', partLabel: '3.' } },
      ],
    });
  });
});
