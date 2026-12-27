import { ChangeDetectionStrategy, Component, DestroyRef, inject, OnInit, signal, ViewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Drawer } from '@openng/optimus-ui/drawer';
import { Select } from '@openng/optimus-ui/select';
import { EnsemblesApiService } from '../../../core/api';
import { TranslationService } from '../../../core/translation.service';
import { Ensemble, SheetMusic, SheetMusicSearchResult } from '../../../model/datamodels';
import { EscapeWhenOnTop } from '../../../shared/directives/escape-when-on-top';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { SheetDetail } from '../sheet-detail';
import { ExploreView } from './explore-view';
import { PageHeader } from '../../../shared/components/page-header/page-header';
import { OPENED_IN_APP } from '../opener';

/**
 * Discovering pieces without a query, a page of its own next to the sheets list: the shelves
 * ignore the list's search and filters, so they don't fit in as one of its view modes. A tag
 * leads to the list filtered by it.
 */
@Component({
  selector: 'app-explore-page',
  imports: [PageHeader, FormsModule, Select, Drawer, EscapeWhenOnTop, TranslatePipe, ExploreView, SheetDetail],
  templateUrl: './explore-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExplorePage implements OnInit {
  private static readonly DRAWER_BREAKPOINT = '(min-width: 960px)';

  @ViewChild(ExploreView) private exploreView?: ExploreView;

  protected readonly t = inject(TranslationService);
  private readonly ensemblesApi = inject(EnsemblesApiService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly ensembles = signal<Ensemble[]>([]);
  /** Shows the "needs attention" shelf and coverage for this ensemble. */
  protected readonly selectedEnsemble = signal<Ensemble | null>(null);

  protected readonly detailDrawerVisible = signal(false);
  protected readonly selectedSheet = signal<SheetMusicSearchResult | null>(null);

  ngOnInit(): void {
    this.ensemblesApi
      .find({ size: 200 })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((res) => this.ensembles.set(res.data ?? []));
  }

  protected onTagSelected(tag: string): void {
    this.router.navigate(['/sheets'], { queryParams: { tag } });
  }

  protected openSheet(sheet: SheetMusicSearchResult): void {
    if (window.matchMedia(ExplorePage.DRAWER_BREAKPOINT).matches) {
      this.selectedSheet.set(sheet);
      this.detailDrawerVisible.set(true);
    } else {
      this.router.navigate(['/sheets', sheet.id], { state: OPENED_IN_APP });
    }
  }

  protected onDetailEdit(sheet: SheetMusic): void {
    this.router.navigate(['/sheets', sheet.id, 'edit'], { state: OPENED_IN_APP });
  }

  protected onDetailDeleted(): void {
    this.detailDrawerVisible.set(false);
    this.selectedSheet.set(null);
    this.exploreView?.reload();
  }
}
