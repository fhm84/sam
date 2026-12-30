import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, forkJoin, of, switchMap } from 'rxjs';
import { CollectionsApiService } from '../../core/api/collections-api.service';
import { AuthService } from '../../core/auth/auth.service';
import { AREA_ROLES } from '../../core/auth/roles';
import { MyAccessService } from '../../core/auth/my-access.service';
import { MyCollection, NextConcert as Concert } from '../../model/datamodels';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { formatLocalDate } from '../../shared/utils/date.utils';
import { EnsembleCoverage } from './ensemble-coverage/ensemble-coverage';
import { NextConcert } from './next-concert/next-concert';

type Area = keyof typeof AREA_ROLES;

/** How many of their collections the home page shows; the rest are a click away. */
const SHOWN_COLLECTIONS = 6;

@Component({
  selector: 'app-home',
  imports: [RouterLink, TranslatePipe, EnsembleCoverage, NextConcert],
  templateUrl: './home.html',
  styleUrl: './home.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Home {
  private readonly auth = inject(AuthService);
  private readonly myAccess = inject(MyAccessService);
  private readonly collectionsApi = inject(CollectionsApiService);

  /** No seat and not the whole archive: explain that instead of offering an empty archive. */
  protected readonly noMusic = this.myAccess.noMusic;

  /** With a seat: the personal section (their collections, "Zum Anspielen", My Parts) on top. */
  protected readonly hasSeat = computed(() => !!this.myAccess.access()?.activeSeat);

  /** The archive browser, for those who read the whole archive (shown until access is known). */
  protected readonly showArchive = this.myAccess.showsArchive;

  /** Share links are created by the librarian, the admin and conductors: only they get "Freigaben". */
  protected readonly canShare = this.myAccess.managesCollections;

  /** The same people see how well their ensembles are covered. */
  protected readonly managesEnsembles = this.myAccess.managesCollections;

  private readonly myCollections = signal<MyCollection[] | null>(null);
  protected readonly collectionsLoaded = computed(() => this.myCollections() !== null);
  protected readonly trialCollections = computed(() => (this.myCollections() ?? []).filter((c) => c.trial));
  /** The coming concert stands on top on its own, so it isn't listed again. */
  protected readonly nextConcert = signal<Concert | null>(null);
  private readonly releasedCollections = computed(() =>
    (this.myCollections() ?? []).filter((c) => !c.trial && c.collection?.id !== this.nextConcert()?.collection?.id),
  );
  protected readonly shownCollections = computed(() => this.releasedCollections().slice(0, SHOWN_COLLECTIONS));
  protected readonly moreCollections = computed(() => this.releasedCollections().length > SHOWN_COLLECTIONS);

  constructor() {
    this.myAccess
      .load()
      .pipe(
        // Together, so the list doesn't jump when the concert arrives
        switchMap((access) =>
          forkJoin({
            list: access?.activeSeat ? this.collectionsApi.myCollections().pipe(catchError(() => of([]))) : of([]),
            concert: this.collectionsApi.nextConcert().pipe(catchError(() => of(null))),
          }),
        ),
        takeUntilDestroyed(),
      )
      .subscribe(({ list, concert }) => {
        this.nextConcert.set(concert);
        this.myCollections.set(list);
      });
  }

  protected mayOpen(area: Area): boolean {
    return this.auth.hasAnyRole(AREA_ROLES[area]);
  }

  protected readonly formatDate = formatLocalDate;

  protected readonly showAdminLinks = computed(() =>
    (['ensembles', 'instruments', 'configuration', 'eventLogs'] as const).some((area) => this.mayOpen(area)),
  );
}
