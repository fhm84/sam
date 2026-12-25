import { DocumentDownload, Instrumentation } from '../../../model/datamodels';
import { assignRequest, AssignRow, rowProblem, rowsFor, SHEET_ITSELF } from './assign-rows';

const doc = (id: string, filename = id) => ({ id, filename }) as DocumentDownload;
const row = (values: Partial<AssignRow>): AssignRow => ({ doc: doc('d'), targets: [], newPart: null, type: null, ...values });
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
