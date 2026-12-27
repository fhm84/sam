import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, Subscription, debounceTime } from 'rxjs';
import { TableLazyLoadEvent, TableModule } from '@openng/optimus-ui/table';
import { Button } from '@openng/optimus-ui/button';
import { IconField } from '@openng/optimus-ui/iconfield';
import { InputIcon } from '@openng/optimus-ui/inputicon';
import { InputText } from '@openng/optimus-ui/inputtext';

import { SheetsApiService } from '../../../core/api/sheets-api.service';
import { TranslationService } from '../../../core/translation.service';
import { SheetMusicSearchResult } from '../../../model/datamodels';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';

/** Finds the sheet that documents go to, for the dialogs that link or move them. Starts afresh with each dialog. */
@Component({
  selector: 'app-sheet-search',
  imports: [TableModule, Button, IconField, InputIcon, InputText, TranslatePipe],
  templateUrl: './sheet-search.html',
  styleUrl: './sheet-search.scss',
  host: { class: 'flex flex-col gap-4' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SheetSearch {
  protected readonly t = inject(TranslationService);
  private readonly sheetsApi = inject(SheetsApiService);

  readonly selected = input<SheetMusicSearchResult | null>(null);
  /** The sheet confirmed last, offered while none is selected: scans of one sheet come one after the other. */
  readonly lastSheet = input<SheetMusicSearchResult | null>(null);
  readonly chosen = output<SheetMusicSearchResult>();

  private query = '';
  protected readonly page = signal(0);
  protected readonly rows = signal(10);
  protected readonly results = signal<SheetMusicSearchResult[]>([]);
  protected readonly total = signal(0);
  protected readonly searching = signal(false);
  private readonly typed = new Subject<string>();
  private request: Subscription | null = null;

  constructor() {
    this.typed.pipe(debounceTime(300), takeUntilDestroyed()).subscribe((query) => {
      this.query = query;
      this.page.set(0);
      this.search();
    });
    inject(DestroyRef).onDestroy(() => this.request?.unsubscribe());
  }

  protected onInput(event: Event): void {
    this.typed.next((event.target as HTMLInputElement).value);
  }

  /** Also loads the first page, once the table exists. */
  protected onLazyLoad(event: TableLazyLoadEvent): void {
    const rows = event.rows ?? this.rows();
    this.rows.set(rows);
    this.page.set(Math.floor((event.first ?? 0) / rows));
    this.search();
  }

  private search(): void {
    this.request?.unsubscribe();
    this.searching.set(true);
    this.request = this.sheetsApi
      .find({ query: this.query || undefined, page: this.page(), size: this.rows() })
      .subscribe({
        next: (res) => {
          this.results.set(res.data ?? []);
          this.total.set(res.totalCount ?? 0);
          this.searching.set(false);
        },
        error: () => this.searching.set(false),
      });
  }
}
