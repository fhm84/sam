import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';

import { InstrumentOptionsService } from './instrument-options.service';
import { InstrumentsApiService } from './api/instruments-api.service';
import { Instrument, PaginatedResponse } from '../model/datamodels';
import { PAGE_SIZE_LIMIT } from '../shared/constants';

describe('InstrumentOptionsService', () => {
  const tuba: Instrument = { id: 'tuba', name: 'Tuba' };
  const horn: Instrument = { id: 'horn', name: 'Horn', transposition: 'F' };
  const page = (data: Instrument[], totalCount = data.length): PaginatedResponse<Instrument> => ({ data, totalCount });

  let find: ReturnType<typeof vi.fn>;
  let service: InstrumentOptionsService;

  beforeEach(() => {
    find = vi.fn(() => of(page([tuba, horn])));
    TestBed.configureTestingModule({ providers: [{ provide: InstrumentsApiService, useValue: { find } }] });
    service = TestBed.inject(InstrumentOptionsService);
  });

  it('loads once for all callers and labels the options', () => {
    const reply = new Subject<PaginatedResponse<Instrument>>();
    find.mockReturnValue(reply);
    const answers: Instrument[][] = [];

    service.load().subscribe((all) => answers.push(all));
    service.load().subscribe((all) => answers.push(all));
    expect(service.loading()).toBe(true);
    reply.next(page([tuba, horn]));
    reply.complete();
    service.load().subscribe((all) => answers.push(all));

    expect(find).toHaveBeenCalledTimes(1);
    expect(answers).toEqual([[tuba, horn], [tuba, horn], [tuba, horn]]);
    expect(service.options()).toEqual([
      { label: 'Tuba', value: 'tuba' },
      { label: 'Horn (F)', value: 'horn' },
    ]);
    expect(service.loading()).toBe(false);
  });

  it('asks in pages every login may request', () => {
    const many = Array.from({ length: PAGE_SIZE_LIMIT }, (_, i) => ({ id: `i${i}`, name: `I${i}` }));
    find.mockImplementation(({ page: n }: { page: number }) =>
      of(n === 0 ? page(many, PAGE_SIZE_LIMIT + 1) : page([tuba], PAGE_SIZE_LIMIT + 1)),
    );

    service.load();

    expect(find.mock.calls).toEqual([[{ page: 0, size: PAGE_SIZE_LIMIT }], [{ page: 1, size: PAGE_SIZE_LIMIT }]]);
    expect(service.instruments()).toHaveLength(PAGE_SIZE_LIMIT + 1);
  });

  it('refreshes only a list that was loaded', () => {
    service.refresh();
    expect(find).not.toHaveBeenCalled();

    service.load();
    find.mockReturnValue(of(page([tuba])));
    service.refresh();

    expect(find).toHaveBeenCalledTimes(2);
    expect(service.instruments()).toEqual([tuba]);
  });

  it('keeps the refreshed list when the older answer comes later', () => {
    const older = new Subject<PaginatedResponse<Instrument>>();
    find.mockReturnValueOnce(older).mockReturnValueOnce(of(page([tuba])));

    service.load();
    service.refresh();
    older.next(page([tuba, horn]));
    older.complete();

    expect(service.instruments()).toEqual([tuba]);
    expect(service.loading()).toBe(false);
  });

  it('tries again on the next load after a failure', () => {
    find.mockReturnValueOnce(throwError(() => new Error('offline')));

    service.load();
    expect(service.loading()).toBe(false);
    expect(service.instruments()).toEqual([]);

    service.load();
    expect(find).toHaveBeenCalledTimes(2);
    expect(service.instruments()).toEqual([tuba, horn]);
  });
});
