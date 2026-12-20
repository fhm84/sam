import { applyDetail, applyRequest, choicesComplete, choicesFrom, emptyChoices } from './classification-form';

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
    expect(applyDetail(c, () => '')).toBe('March — Brahms · Tuba (1.)');
  });

  it('sends only the sheet id for an existing sheet', () => {
    const c = choicesFrom({ matchedSheetTitle: 'March', suggested: { sheetId: 's1', composerName: 'Brahms' } } as never);
    expect(applyRequest(c)).toEqual({ sheetId: 's1', attachmentType: 'UNSPECIFIED' });
    expect(applyDetail(c, () => '')).toBe('March');
  });
});
