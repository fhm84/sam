import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Tab, TabList, TabPanel, TabPanels, Tabs } from '@openng/optimus-ui/tabs';
import { catchError, forkJoin, map, of, switchMap } from 'rxjs';
import { CollectionsApiService } from '../../core/api/collections-api.service';
import { AuthService } from '../../core/auth/auth.service';
import { MyAccessService } from '../../core/auth/my-access.service';
import { MyCollection, NextConcert as Concert } from '../../model/datamodels';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { formatLocalDate } from '../../shared/utils/date.utils';
import { EnsembleCoverage } from './ensemble-coverage/ensemble-coverage';
import { Inbox } from './inbox/inbox';
import { NextConcert } from './next-concert/next-concert';

/** How many of their collections the home page shows; the rest are a click away. */
const SHOWN_COLLECTIONS = 6;

@Component({
  selector: 'app-home',
  imports: [RouterLink, Tabs, TabList, Tab, TabPanels, TabPanel, TranslatePipe, EnsembleCoverage, Inbox, NextConcert],
  templateUrl: './home.html',
  styleUrl: './home.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Home {
  private readonly auth = inject(AuthService);
  private readonly myAccess = inject(MyAccessService);
  private readonly collectionsApi = inject(CollectionsApiService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  /** No seat and not the whole archive: explain that instead of offering an empty archive. */
  protected readonly noMusic = this.myAccess.noMusic;

  /** With a seat: the personal section (their collections, "Zum Anspielen", My Parts) on top. */
  protected readonly hasSeat = computed(() => !!this.myAccess.access()?.activeSeat);

  /** The librarian, the admin and conductors see how well their ensembles are covered. */
  protected readonly managesEnsembles = this.myAccess.managesCollections;

  /** The librarian and the admin get the inbox and the ensembles in tabs. */
  protected readonly showTabs = this.auth.canWrite;
  /** In the address, so that "back" from a piece leads to the same tab. */
  protected readonly tab = toSignal(
    this.route.queryParamMap.pipe(map((params) => (params.get('tab') === 'ensemble' ? 'ensemble' : 'inbox'))),
    { initialValue: 'inbox' },
  );

  private readonly myCollections = signal<MyCollection[] | null>(null);
  protected readonly collectionsLoaded = computed(() => this.myCollections() !== null);
  /**
   * Links to the main areas only for those the page has nothing else for, e.g. a login with full
   * archive access but no seat; the menu has them for everyone. Once access is known, so they
   * don't show up and vanish again.
   */
  protected readonly showLinks = computed(() => this.collectionsLoaded() && !this.hasSeat() && !this.managesEnsembles());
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

  protected selectTab(tab: unknown): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tab: tab === 'ensemble' ? 'ensemble' : null },
      replaceUrl: true,
    });
  }

  protected readonly formatDate = formatLocalDate;
}
