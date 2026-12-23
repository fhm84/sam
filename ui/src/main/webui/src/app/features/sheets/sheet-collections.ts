import { Component, DestroyRef, inject, OnChanges, OnInit, signal, ChangeDetectionStrategy, input } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Subject, debounceTime } from 'rxjs';
import { TableLazyLoadEvent, TableModule } from '@openng/optimus-ui/table';
import { Dialog } from '@openng/optimus-ui/dialog';
import { ConfirmationService, MessageService } from '@openng/optimus-ui/api';
import { Button } from '@openng/optimus-ui/button';
import { InputText } from '@openng/optimus-ui/inputtext';
import { IconField } from '@openng/optimus-ui/iconfield';
import { InputIcon } from '@openng/optimus-ui/inputicon';
import { FloatLabel } from '@openng/optimus-ui/floatlabel';
import { Tooltip } from '@openng/optimus-ui/tooltip';
import { Tag } from '@openng/optimus-ui/tag';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { TranslationService } from '../../core/translation.service';
import { CollectionsApiService } from '../../core/api';
import { SheetCollection } from '../../model/datamodels';
import { AuthService } from '../../core/auth/auth.service';

@Component({
  selector: 'app-sheet-collections',
  imports: [
    RouterLink,
    ReactiveFormsModule,
    TableModule,
    Dialog,
    Button,
    InputText,
    IconField,
    InputIcon,
    FloatLabel,
    Tooltip,
    Tag,
    TranslatePipe,
  ],
  templateUrl: './sheet-collections.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './sheet-collections.scss',
})
export class SheetCollections implements OnInit, OnChanges {
  protected readonly t = inject(TranslationService);
  protected readonly auth = inject(AuthService);
  private readonly collectionsApi = inject(CollectionsApiService);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly messageService = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);

  readonly sheetId = input.required<string>();

  // ── Membership table ───────────────────────────────────
  protected readonly collections = signal<SheetCollection[]>([]);
  protected readonly loading = signal(true);

  // ── Add dialog ─────────────────────────────────────────
  protected readonly addDialogVisible = signal(false);
  protected readonly saving = signal(false);
  protected readonly selectedCollection = signal<SheetCollection | null>(null);

  protected readonly searchResults = signal<SheetCollection[]>([]);
  protected readonly searchTotal = signal(0);
  protected readonly searchLoading = signal(false);
  protected readonly searchRows = signal(10);
  protected readonly searchPage = signal(0);
  private currentQuery = '';
  private readonly searchSubject = new Subject<string>();

  protected readonly identifierForm = new FormGroup({
    identifier: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
  });

  protected get canAdd(): boolean {
    return !!this.selectedCollection() && this.identifierForm.valid;
  }

  protected isSelected(col: SheetCollection): boolean {
    return this.selectedCollection()?.id === col.id;
  }

  ngOnInit(): void {
    this.searchSubject
      .pipe(debounceTime(300), takeUntilDestroyed(this.destroyRef))
      .subscribe((query) => {
        this.currentQuery = query;
        this.selectedCollection.set(null);
        this.searchPage.set(0);
        this.doSearch();
      });
  }

  ngOnChanges(): void {
    if (this.sheetId()) {
      this.loadCollections();
    }
  }

  private loadCollections(): void {
    this.loading.set(true);
    this.collectionsApi.getCollectionsForSheet(this.sheetId(), { page: 0, size: 100 }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (res) => {
        this.collections.set(res.data ?? []);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
      },
    });
  }

  // ── Add ───────────────────────────────────────────────
  public openAdd(): void {
    this.selectedCollection.set(null);
    this.currentQuery = '';
    this.searchPage.set(0);
    this.identifierForm.reset();
    this.searchResults.set([]);
    this.addDialogVisible.set(true);
    this.doSearch();
  }

  protected onSearchInput(event: Event): void {
    this.searchSubject.next((event.target as HTMLInputElement).value);
  }

  protected onSearchLazyLoad(event: TableLazyLoadEvent): void {
    this.searchPage.set(Math.floor((event.first ?? 0) / (event.rows ?? this.searchRows())));
    this.searchRows.set(event.rows ?? this.searchRows());
    this.doSearch();
  }

  protected selectCollection(col: SheetCollection): void {
    this.selectedCollection.set(col);
  }

  private doSearch(): void {
    this.searchLoading.set(true);
    const currentIds = new Set(this.collections().map((c) => c.id?.toString()));
    this.collectionsApi
      .find({ name: this.currentQuery || undefined, page: this.searchPage(), size: this.searchRows() })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.searchResults.set((res.data ?? []).filter((c) => !currentIds.has(c.id?.toString())));
          this.searchTotal.set(res.totalCount ?? 0);
          this.searchLoading.set(false);
        },
        error: () => {
          this.searchLoading.set(false);
        },
      });
  }

  protected onAdd(): void {
    if (!this.canAdd) return;
    const payload = {
      type: 'SHEET' as const,
      identifier: this.identifierForm.controls.identifier.value,
      sheetId: this.sheetId(),
    };
    this.saving.set(true);
    this.collectionsApi.addItem(this.selectedCollection()!.id!.toString(), payload).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.saving.set(false);
        this.addDialogVisible.set(false);
        this.messageService.add({
          severity: 'success',
          summary: this.t.t('collections.items.messages.sheetAdded'),
        });
        this.loadCollections();
      },
      error: () => {
        this.saving.set(false);
      },
    });
  }

  // ── Remove ────────────────────────────────────────────
  protected confirmRemove(collection: SheetCollection): void {
    const collectionSheetId = collection.items?.[0]?.id?.toString();
    if (!collectionSheetId) return;
    this.confirmationService.confirm({
      message: this.t
        .t('sheets.collections.remove.confirm')
        .replace('{name}', collection.name ?? ''),
      header: this.t.t('sheets.collections.remove.header'),
      icon: 'pi pi-exclamation-triangle',
      acceptButtonStyleClass: 'p-button-danger',
      accept: () => {
        this.collectionsApi.removeItem(collection.id!.toString(), collectionSheetId).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
          next: () => {
            this.messageService.add({
              severity: 'success',
              summary: this.t.t('collections.items.messages.removed'),
            });
            this.loadCollections();
          },
          error: () => {},
        });
      },
    });
  }
}
