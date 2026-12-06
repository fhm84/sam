import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, catchError, map, of, shareReplay, tap } from 'rxjs';
import { MyAccess } from '../../model/datamodels';
import { SKIP_ERROR_TOAST } from '../error.interceptor';
import { AuthService } from './auth.service';

/**
 * What the logged-in user may read (ADR-0021), loaded once per page load from `/api/me/access`.
 * The UI uses it to explain an empty archive instead of showing empty lists; the server enforces
 * the access on every endpoint regardless, so a failed load just shows the full UI.
 */
@Injectable({ providedIn: 'root' })
export class MyAccessService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);

  /** `null` until loaded, or when loading failed. */
  readonly access = signal<MyAccess | null>(null);

  /** Neither a seat nor the whole archive: nothing is released to the user, only their own data is there. */
  readonly noMusic = computed(() => {
    const access = this.access();
    return access !== null && !access.wholeArchive && !access.activeSeat;
  });

  /** The ensembles the user conducts: they change those ensembles' collections. */
  readonly conductorOf = computed<ReadonlySet<string>>(
    () => new Set(this.access()?.conductorOf ?? []),
  );

  readonly isConductor = computed(() => this.conductorOf().size > 0);

  /** Librarian, admin or a conductor: they create collections and share links (ADR-0021). */
  readonly managesCollections = computed(() => this.auth.canWrite() || this.isConductor());

  /** Whether to offer the archive browser: not to those who read only what is released to them (offered until loaded). */
  readonly showsArchive = computed(() => this.access()?.wholeArchive ?? true);

  /** The instruments of the user's active seats: their parts are highlighted as the user's own. */
  readonly ownInstruments = computed<ReadonlySet<string>>(() => new Set(this.access()?.ownInstrumentIds ?? []));

  /** Instruments whose parts can stand in for the user's own (alternate / fallback options of their voices). */
  readonly standInInstruments = computed<ReadonlySet<string>>(
    () => new Set(this.access()?.standInInstrumentIds ?? []),
  );

  /** Whether the user plays an instrument somewhere: only then are parts highlighted and "only mine" offered. */
  readonly hasOwnParts = computed(() => this.ownInstruments().size > 0);

  /**
   * Whether to offer the export of every part of a piece or collection (and a collection's table of
   * contents): to those who manage collections and to users without a part of their own. A
   * musician gets the download of their own parts instead.
   */
  readonly showsFullExport = computed(() => this.managesCollections() || !this.hasOwnParts());

  /** How a part relates to the user: their own instrument, a stand-in for it, or neither. */
  partKind(instrumentId: string | undefined): 'own' | 'standIn' | null {
    if (!instrumentId) return null;
    if (this.ownInstruments().has(instrumentId)) return 'own';
    if (this.standInInstruments().has(instrumentId)) return 'standIn';
    return null;
  }

  private loaded$?: Observable<MyAccess | null>;

  load(): Observable<MyAccess | null> {
    this.loaded$ ??= this.http
      .get<MyAccess>('/api/me/access', { context: new HttpContext().set(SKIP_ERROR_TOAST, true) })
      .pipe(
        tap((access) => this.access.set(access)),
        map((access): MyAccess | null => access),
        catchError(() => {
          // Not kept: the route guards run before the login, so the next call asks again
          this.loaded$ = undefined;
          return of(null);
        }),
        shareReplay(1),
      );
    return this.loaded$;
  }
}
