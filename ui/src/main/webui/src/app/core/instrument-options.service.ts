import { computed, inject, Injectable, signal } from '@angular/core';
import { EMPTY, expand, map, Observable, reduce, shareReplay, tap } from 'rxjs';
import { InstrumentsApiService } from './api/instruments-api.service';
import { Instrument } from '../model/datamodels';
import { PAGE_SIZE_LIMIT } from '../shared/constants';
import { instrumentLabel } from '../shared/utils/format.utils';

export interface InstrumentOption {
  label: string;
  value: string;
  /** Other names to find it by; a select searches them with `filterBy="label,aliases"`. */
  aliases?: string[];
}

/** An instrument as an option: `{ label: "Tenorhorn (Bb)", value: id, aliases }`. */
export function instrumentOption(instrument: Instrument): InstrumentOption {
  return { label: instrumentLabel(instrument), value: instrument.id!, aliases: instrument.aliases };
}

/**
 * The instrument catalogue for selects and pickers, loaded once per session instead of once per
 * form. Callers call {@link load} when they need it (a form's init, a panel's first opening) and
 * read the signals, or use the list it returns. Pages that change instruments call {@link refresh}.
 */
@Injectable({ providedIn: 'root' })
export class InstrumentOptionsService {
  private readonly api = inject(InstrumentsApiService);

  private readonly list = signal<Instrument[] | null>(null);
  private readonly pending = signal(false);
  /** The current request, shared by every caller; null before the first load and after a failure. */
  private request: Observable<Instrument[]> | null = null;
  /** Counts requests: only the latest one may change the state (a refresh wins over an older answer). */
  private generation = 0;

  /** All instruments in the server's order; empty until loaded. */
  readonly instruments = computed(() => this.list() ?? []);
  /** All instruments for `p-select`. */
  readonly options = computed(() => this.instruments().map(instrumentOption));
  readonly loading = this.pending.asReadonly();

  /**
   * Starts loading unless loaded or loading, and returns the list once it is there (subscribing is
   * optional). A failed load is tried again on the next call.
   */
  load(): Observable<Instrument[]> {
    return this.request ?? this.fetch();
  }

  /** Reloads after a change, if anything loaded the list before; otherwise the next {@link load} does. */
  refresh(): void {
    if (this.request) this.fetch();
  }

  private fetch(): Observable<Instrument[]> {
    const generation = ++this.generation;
    const latest = () => generation === this.generation;
    this.pending.set(true);
    const request = this.fetchAll().pipe(
      tap({
        next: (instruments) => {
          if (latest()) this.list.set(instruments);
        },
        // The error interceptor shows the toast; the next load() tries again
        error: () => {
          if (latest()) this.request = null;
        },
        finalize: () => {
          if (latest()) this.pending.set(false);
        },
      }),
      shareReplay(1),
    );
    this.request = request;
    request.subscribe({ error: () => {} });
    return request;
  }

  /** Every page of at most {@link PAGE_SIZE_LIMIT}, the size each login may ask for. */
  private fetchAll(): Observable<Instrument[]> {
    const page = (n: number) =>
      this.api.find({ page: n, size: PAGE_SIZE_LIMIT }).pipe(map((res) => ({ n, res })));
    return page(0).pipe(
      expand(({ n, res }) =>
        (n + 1) * PAGE_SIZE_LIMIT < (res.totalCount ?? 0) && (res.data?.length ?? 0) > 0 ? page(n + 1) : EMPTY,
      ),
      reduce((all, { res }) => all.concat(res.data ?? []), [] as Instrument[]),
    );
  }
}
