import { applyDetail, applyRequest, choicesComplete, choicesFrom, emptyChoices, fieldsToCheck } from './classification-form';
import { Instrumentation } from '../../../model/datamodels';

describe('classification form', () => {
  it('a new sheet needs a title, and a chosen person when one is meant to be picked', () => {
    const c = emptyChoices();
    expect(choicesComplete(c)).toBe(false);
    c.sheet.title = 'March';
    expect(choicesComplete(c)).toBe(true);
    c.composer = { mode: 'existing', picked: 'Brah', name: '' };
    expect(choicesComplete(c)).toBe(false);
    c.composer.picked = { id: 'p1', name: 'Brahms' };
    expect(choicesComplete(c)).toBe(true);
    c.part = { ...c.part, mode: 'new', instrumentName: ' ' };
    expect(choicesComplete(c)).toBe(false);
  });

  it('an existing sheet needs a sheet chosen in the search, not just typed', () => {
    const c = emptyChoices();
    c.sheet = { ...c.sheet, mode: 'existing', existing: 'Marc' };
    // An unfinished composer doesn't count for an existing piece
    c.composer = { mode: 'new', picked: null, name: '' };
    expect(choicesComplete(c)).toBe(false);
    c.sheet.existing = { id: 's1', title: 'March' } as never;
    expect(choicesComplete(c)).toBe(true);
  });

  it('sends a new sheet with its people and part, trimmed', () => {
    const c = choicesFrom({
      instrumentCandidates: [],
      suggested: {
        title: ' March ',
        subtitle: ' ',
        iswc: 'T-1',
        composerName: 'Brahms',
        arrangerId: 'p2',
        instrumentName: 'Tuba',
        partLabel: '1.',
        attachmentType: 'PART',
      },
    } as never);
    expect(applyRequest(c)).toEqual({
      title: 'March',
      iswc: 'T-1',
      composerName: 'Brahms',
      arrangerId: 'p2',
      instrumentName: 'Tuba',
      partLabel: '1.',
      attachmentType: 'PART',
    });
    expect(applyDetail(c, () => '')).toBe('March — Brahms · Tuba · 1.');
  });

  it('marks what the AI was unsure about until the user changes it', () => {
    const analysis = {
      composer: 'Brahms',
      uncertainFields: ['TITLE', 'COMPOSER', 'YEAR_OF_COMPOSITION', 'INSTRUMENT', 'PART_LABEL'],
      suggested: { title: 'March', composerId: 'p1', yearOfComposition: 1890, instrumentName: 'Tuba', partLabel: '1.' },
    } as never;
    const c = choicesFrom(analysis);
    expect([...fieldsToCheck(analysis, c)]).toEqual(['TITLE', 'COMPOSER', 'YEAR_OF_COMPOSITION', 'INSTRUMENT', 'PART_LABEL']);

    c.sheet = { ...c.sheet, title: 'Marsch', year: null };
    c.composer = { mode: 'existing', picked: { id: 'p2', name: 'Bach' }, name: '' };
    c.part = { ...c.part, mode: 'none' };
    expect([...fieldsToCheck(analysis, c)]).toEqual(['PART_LABEL']);
  });

  it('marks the title of an existing piece until another one is chosen', () => {
    const analysis = { uncertainFields: ['TITLE'], suggested: { sheetId: 's1', title: 'March' } } as never;
    const c = choicesFrom(analysis);
    expect(fieldsToCheck(analysis, c).has('TITLE')).toBe(true);
    c.sheet = { ...c.sheet, existing: { id: 's2', title: 'Marsch' } as never };
    expect(fieldsToCheck(analysis, c).size).toBe(0);
  });

  it('marks nothing when the analysis names nothing', () => {
    expect(fieldsToCheck({ suggested: { title: 'March' } } as never, emptyChoices()).size).toBe(0);
  });

  it('sends only the sheet id for an existing sheet', () => {
    const c = choicesFrom({ matchedSheetTitle: 'March', suggested: { sheetId: 's1', composerName: 'Brahms' } } as never);
    expect(applyRequest(c)).toEqual({ sheetId: 's1', attachmentType: 'UNSPECIFIED' });
    expect(applyDetail(c, () => '')).toBe('March');
  });

  it('offers several pieces of the same title for choosing, and a similar one only besides a new piece', () => {
    const twins = [{ id: 's1', title: 'March', score: 1 }, { id: 's2', title: 'march', score: 1 }];
    const several = choicesFrom({ sheetCandidates: twins, suggested: { title: 'March ' } } as never);
    expect(several.sheet.mode).toBe('existing');
    expect(choicesComplete(several)).toBe(false);

    const similar = choicesFrom({ sheetCandidates: [{ id: 's3', title: 'Marches', score: 0.6 }], suggested: { title: 'March' } } as never);
    expect(similar.sheet.mode).toBe('new');

    // The agent may suggest another piece than the title match
    const agent = choicesFrom({ matchedSheetTitle: 'March', sheetCandidates: [...twins, { id: 's3', title: 'Marches' }], suggested: { sheetId: 's3' } } as never);
    expect(applyDetail(agent, () => '')).toBe('Marches');
  });

  it('sends tags and notes, also for an existing sheet, and nothing when empty', () => {
    const c = choicesFrom({ matchedSheetTitle: 'March', suggested: { sheetId: 's1' } } as never);
    c.notes = { tags: ['opener'], notes: ' Page 2 torn ' };
    expect(applyRequest(c)).toEqual({ sheetId: 's1', attachmentType: 'UNSPECIFIED', tags: ['opener'], notes: 'Page 2 torn' });
    c.notes = { tags: [], notes: ' ' };
    expect(applyRequest(c)).toEqual({ sheetId: 's1', attachmentType: 'UNSPECIFIED' });
  });

  it("sends only the part's id for a part the sheet has, and needs one to be chosen", () => {
    const c = choicesFrom({
      matchedSheetTitle: 'March',
      instrumentCandidates: [{ id: 'horn', name: 'Horn', score: 1 }],
      suggested: { sheetId: 's1', instrumentId: 'horn', partLabel: '2. Horn', clef: 'TREBLE' },
    } as never);
    c.part = { ...c.part, mode: 'part', partId: null };
    expect(choicesComplete(c)).toBe(false);

    c.part.partId = 'p2';
    expect(choicesComplete(c)).toBe(true);
    expect(applyRequest(c)).toEqual({ sheetId: 's1', instrumentationId: 'p2', attachmentType: 'UNSPECIFIED' });
    const parts = [{ id: 'p2', partLabel: '2.', instrument: { id: 'horn', name: 'Horn' } }] as Instrumentation[];
    expect(applyDetail(c, () => '', parts)).toContain('Horn');
  });
});
