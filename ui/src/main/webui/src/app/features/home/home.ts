import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { EMPTY, switchMap } from 'rxjs';
import { CollectionsApiService } from '../../core/api/collections-api.service';
import { AuthService } from '../../core/auth/auth.service';
import { AREA_ROLES } from '../../core/auth/roles';
import { MyAccessService } from '../../core/auth/my-access.service';
import { MyCollection } from '../../model/datamodels';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { fromLocalDateString } from '../../shared/utils/date.utils';

type Area = keyof typeof AREA_ROLES;

/** How many of their collections the home page shows; the rest are a click away. */
const SHOWN_COLLECTIONS = 6;

@Component({
  selector: 'app-home',
  imports: [RouterLink, TranslatePipe],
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
  protected readonly showArchive = computed(() => this.myAccess.access()?.wholeArchive ?? true);

  /** Share links are created by the librarian, the admin and conductors: only they get "Freigaben". */
  protected readonly canShare = computed(() => this.auth.canWrite() || this.myAccess.isConductor());

  private readonly myCollections = signal<MyCollection[] | null>(null);
  protected readonly collectionsLoaded = computed(() => this.myCollections() !== null);
  protected readonly trialCollections = computed(() => (this.myCollections() ?? []).filter((c) => c.trial));
  private readonly releasedCollections = computed(() => (this.myCollections() ?? []).filter((c) => !c.trial));
  protected readonly shownCollections = computed(() => this.releasedCollections().slice(0, SHOWN_COLLECTIONS));
  protected readonly moreCollections = computed(() => this.releasedCollections().length > SHOWN_COLLECTIONS);

  constructor() {
    this.myAccess
      .load()
      .pipe(
        switchMap((access) => (access?.activeSeat ? this.collectionsApi.myCollections() : EMPTY)),
        takeUntilDestroyed(),
      )
      .subscribe({ next: (list) => this.myCollections.set(list), error: () => this.myCollections.set([]) });
  }

  protected mayOpen(area: Area): boolean {
    return this.auth.hasAnyRole(AREA_ROLES[area]);
  }

  protected formatDate(date?: Date): string {
    return fromLocalDateString(date)?.toLocaleDateString() ?? '';
  }

  protected readonly showAdminLinks = computed(() =>
    (['ensembles', 'instruments', 'configuration', 'eventLogs'] as const).some((area) => this.mayOpen(area)),
  );
}
