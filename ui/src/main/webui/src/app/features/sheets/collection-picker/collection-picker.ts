import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, model, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, debounceTime, of, Subject, switchMap } from 'rxjs';
import { IconField } from '@openng/optimus-ui/iconfield';
import { InputIcon } from '@openng/optimus-ui/inputicon';
import { InputText } from '@openng/optimus-ui/inputtext';
import { TableLazyLoadEvent, TableModule } from '@openng/optimus-ui/table';
import { Tag } from '@openng/optimus-ui/tag';

import { CollectionsApiService } from '../../../core/api';
import { TranslationService } from '../../../core/translation.service';
import { SheetCollection } from '../../../model/datamodels';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';

/** Finds and chooses one of the collections and setlists the user may add sheets to. */
@Component({
  selector: 'app-collection-picker',
  imports: [IconField, InputIcon, InputText, TableModule, Tag, TranslatePipe],
  templateUrl: './collection-picker.html',
  styleUrl: './collection-picker.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CollectionPicker implements OnInit {
  protected readonly t = inject(TranslationService);
  private readonly collectionsApi = inject(CollectionsApiService);
  private readonly destroyRef = inject(DestroyRef);

  readonly selected = model<SheetCollection | null>(null);
  /** Collections not to offer. */
  readonly exclude = input<SheetCollection[]>([]);

  protected readonly collections = signal<SheetCollection[]>([]);
  protected readonly total = signal(0);
  protected readonly loading = signal(false);
  protected readonly rows = signal(10);
  protected readonly page = signal(0);
  private query = '';
  private readonly typed = new Subject<string>();
  private readonly loadRequests = new Subject<void>();

  ngOnInit(): void {
    this.typed.pipe(debounceTime(300), takeUntilDestroyed(this.destroyRef)).subscribe((query) => {
      this.query = query;
      this.selected.set(null);
      this.page.set(0);
      this.load();
    });
    // switchMap: a slow answer to an older search can't overwrite the newer one
    this.loadRequests
      .pipe(
        switchMap(() =>
          this.collectionsApi
            .find({ name: this.query || undefined, page: this.page(), size: this.rows(), writable: true })
            .pipe(catchError(() => of(null))),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((res) => {
        if (res) {
          const excluded = new Set(this.exclude().map((c) => c.id));
          this.collections.set((res.data ?? []).filter((c) => !excluded.has(c.id)));
          this.total.set(res.totalCount ?? 0);
        }
        this.loading.set(false);
      });
  }

  protected onSearchInput(event: Event): void {
    this.typed.next((event.target as HTMLInputElement).value);
  }

  /** Also reports the first page once the table is there. */
  protected onLazyLoad(event: TableLazyLoadEvent): void {
    const rows = event.rows ?? this.rows();
    this.rows.set(rows);
    this.page.set(Math.floor((event.first ?? 0) / rows));
    this.load();
  }

  private load(): void {
    this.loading.set(true);
    this.loadRequests.next();
  }
}
