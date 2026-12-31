import { computed, Directive, inject, input, output } from '@angular/core';

import { AuthService } from '../../../core/auth/auth.service';
import { TranslationService } from '../../../core/translation.service';
import { SheetMusicSearchResult } from '../../../model/datamodels';
import { ROWS_PER_PAGE } from './sheet-list-params';
import { SheetSelection } from './sheet-selection';
import {
  attachmentTooltip,
  coverageIcon,
  coverageTooltip,
  formatScore,
  metricsTooltip,
  pct,
  scoreSeverity,
  totalAttachments,
} from './sheet-list-format';

export interface SheetPage {
  first: number;
  rows: number;
}

/**
 * What the sheet list's two layouts, the table and the cards, share: one page of sheets in,
 * the user's choices out. The page around them loads, filters and acts.
 */
@Directive()
export abstract class SheetListView {
  protected readonly auth = inject(AuthService);
  protected readonly t = inject(TranslationService);

  readonly sheets = input.required<SheetMusicSearchResult[]>();
  readonly loading = input(false);
  readonly first = input(0);
  readonly rows = input(20);
  readonly totalRecords = input(0);
  /** A text search ran: each sheet shows how well it matched. */
  readonly showMatch = input(false);
  /** The match shows its parts (title, composer, phonetic). */
  readonly debugMode = input(false);
  /** An ensemble is chosen: each sheet shows its coverage. */
  readonly showCoverage = input(false);
  /** Translation key of the text shown for no sheets. */
  readonly emptyKey = input('sheets.empty');
  /** The sheets chosen for a bulk action; `null` when the user has none to choose for. */
  readonly selection = input<SheetSelection | null>(null);

  /** How much of the page is chosen, for the box that stands for all of it. */
  protected readonly pageSelected = computed<'all' | 'some' | 'none'>(() => {
    const chosen = this.sheets().filter((sheet) => this.selection()?.has(sheet)).length;
    if (chosen === 0) return 'none';
    return chosen === this.sheets().length ? 'all' : 'some';
  });

  readonly pageChange = output<SheetPage>();
  readonly sheetOpen = output<SheetMusicSearchResult>();
  readonly favoriteToggle = output<SheetMusicSearchResult>();
  readonly addToCollection = output<SheetMusicSearchResult>();
  readonly edit = output<SheetMusicSearchResult>();
  readonly remove = output<SheetMusicSearchResult>();

  protected readonly rowsPerPageOptions = ROWS_PER_PAGE;
  protected readonly pct = pct;
  protected readonly formatScore = formatScore;
  protected readonly scoreSeverity = scoreSeverity;
  protected readonly coverageIcon = coverageIcon;
  protected readonly coverageTooltip = coverageTooltip;
  protected readonly metricsTooltip = metricsTooltip;
  protected readonly totalAttachments = totalAttachments;

  protected attachmentTooltip(sheet: SheetMusicSearchResult): string {
    return attachmentTooltip(sheet, (key, params) => this.t.t(key, params));
  }

  /**
   * Passes on a page the user chose. The table also reports the page it already shows when it is
   * created: that one is dropped, so it doesn't load the same page twice.
   */
  protected changePage(event: { first?: number | null; rows?: number | null }): void {
    const page = { first: event.first ?? 0, rows: event.rows ?? this.rows() };
    if (page.first !== this.first() || page.rows !== this.rows()) {
      this.pageChange.emit(page);
    }
  }
}
