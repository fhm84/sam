import { SheetMusicSearchResult } from '../../../model/datamodels';
import { MAX_SELECTED, SheetSelection } from './sheet-selection';

const sheet = (id: string) => ({ id, title: id }) as SheetMusicSearchResult;

describe('SheetSelection', () => {
  it('keeps the order in which the sheets were chosen', () => {
    const selection = new SheetSelection();
    selection.toggle(sheet('b'));
    selection.toggle(sheet('a'));
    selection.toggle(sheet('c'));
    selection.toggle(sheet('a'));

    expect(selection.ids()).toEqual(['b', 'c']);
    expect(selection.has(sheet('a'))).toBe(false);
  });

  it('chooses a page without losing or repeating what was chosen before', () => {
    const selection = new SheetSelection();
    selection.toggle(sheet('from another page'));
    selection.toggle(sheet('b'));

    selection.set([sheet('a'), sheet('b')], true);
    expect(selection.ids()).toEqual(['from another page', 'b', 'a']);

    selection.set([sheet('a'), sheet('b')], false);
    expect(selection.ids()).toEqual(['from another page']);
  });

  it('forgets a deleted sheet, and all of them when cleared', () => {
    const selection = new SheetSelection();
    selection.set([sheet('a'), sheet('b')], true);
    selection.drop('a');
    expect(selection.ids()).toEqual(['b']);

    selection.clear();
    expect(selection.count()).toBe(0);
  });

  it('says when there are more than the server takes at once', () => {
    const selection = new SheetSelection();
    selection.set(Array.from({ length: MAX_SELECTED }, (_, i) => sheet(`${i}`)), true);
    expect(selection.tooMany()).toBe(false);

    selection.toggle(sheet('one more'));
    expect(selection.tooMany()).toBe(true);
  });
});
