import { SheetCollection } from '../../model/datamodels';
import { isPerformance } from './collection-pieces';

const PAST = { id: 'c1', name: 'Gala', type: 'SETLIST', visibility: 'ADMINS_ONLY', date: '2026-06-14', items: [{ type: 'SHEET' }] };
const performance = (changes: object) => isPerformance({ ...PAST, ...changes } as unknown as SheetCollection);

describe('isPerformance', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2027, 0, 1, 12));
  });
  afterEach(() => vi.useRealTimers());

  it('is a past setlist with pieces, also an archived one', () => {
    expect(performance({})).toBe(true);
    expect(performance({ archived: true })).toBe(true);
    expect(performance({ date: '2026-12-31' })).toBe(true);
  });

  it('is none before its day is over, nor without a date', () => {
    expect(performance({ date: '2027-01-01' })).toBe(false);
    expect(performance({ date: undefined })).toBe(false);
  });

  it('is no draft, no folder and nothing without pieces', () => {
    expect(performance({ visibility: 'PRIVATE' })).toBe(false);
    expect(performance({ type: 'FOLDER' })).toBe(false);
    expect(performance({ items: [{ type: 'TEXT' }] })).toBe(false);
  });
});
