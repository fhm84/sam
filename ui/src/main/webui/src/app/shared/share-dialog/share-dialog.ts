import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  output,
  signal,
  DestroyRef,
  effect,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Button } from '@openng/optimus-ui/button';
import { Dialog } from '@openng/optimus-ui/dialog';
import { InputText } from '@openng/optimus-ui/inputtext';
import { MultiSelect } from '@openng/optimus-ui/multiselect';
import { Select } from '@openng/optimus-ui/select';
import { BestMatchFirst } from '../directives/best-match-first';
import { EscapeWhenClosable } from '../directives/escape-when-closable';
import { TranslatePipe } from '../pipes/translate.pipe';
import { InstrumentOption, instrumentOption } from '../../core/instrument-options.service';
import { TranslationService } from '../../core/translation.service';
import { SharesApiService } from '../../core/api/shares-api.service';
import { CollectionsApiService } from '../../core/api/collections-api.service';
import { CollectionInstrument, ShareResponse, ShareType } from '../../model/datamodels';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

interface ExpiryOption {
  labelKey: string;
  days: number | null;
}

const EXPIRY_OPTIONS: ExpiryOption[] = [
  { labelKey: 'shares.dialog.expiry.7days', days: 7 },
  { labelKey: 'shares.dialog.expiry.30days', days: 30 },
  { labelKey: 'shares.dialog.expiry.1year', days: 365 },
  { labelKey: 'shares.dialog.expiry.never', days: null },
];

/** A link anyone may pass on should end by itself; "never" stays a deliberate choice. */
const DEFAULT_EXPIRY = EXPIRY_OPTIONS[1];

@Component({
  selector: 'app-share-dialog',
  imports: [BestMatchFirst, Dialog, EscapeWhenClosable, Button, InputText, MultiSelect, Select, FormsModule, TranslatePipe],
  templateUrl: './share-dialog.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShareDialogComponent {
  private readonly destroyRef = inject(DestroyRef);

  protected readonly t = inject(TranslationService);
  private readonly sharesApi = inject(SharesApiService);
  private readonly collectionsApi = inject(CollectionsApiService);

  readonly resourceType = input.required<ShareType>();
  readonly resourceId = input.required<string>();
  readonly resourceLabel = input.required<string>();
  readonly visible = input(false);
  readonly visibleChange = output<boolean>();

  protected readonly phase = signal<'setup' | 'creating' | 'ready' | 'error'>('setup');
  protected readonly share = signal<ShareResponse | null>(null);
  protected readonly copied = signal(false);

  protected readonly expiryOptions = EXPIRY_OPTIONS;
  protected readonly selectedExpiry = signal<ExpiryOption>(DEFAULT_EXPIRY);

  /**
   * A collection link can be limited to some instruments' parts, e.g. for a substitute. Only the
   * instruments with parts in the collection are offered, with the number of pieces they play in.
   */
  protected readonly instruments = signal<InstrumentOption[]>([]);
  protected readonly instrumentsFailed = signal(false);
  protected readonly selectedInstrumentIds = signal<string[]>([]);

  constructor() {
    // The parent opens the dialog through the input (p-dialog emits visibleChange only on close):
    // each opening starts afresh, e.g. a second link for another substitute.
    effect(() => {
      if (this.visible()) {
        untracked(() => this.reset());
      }
    });
  }

  private reset(): void {
    this.phase.set('setup');
    this.share.set(null);
    this.copied.set(false);
    this.selectedExpiry.set(DEFAULT_EXPIRY);
    this.selectedInstrumentIds.set([]);
    this.instruments.set([]);
    this.instrumentsFailed.set(false);
    if (this.resourceType() === 'COLLECTION') {
      this.loadInstruments();
    }
  }

  /** Loads once per opening; a failure shows a hint and isn't retried (no request loop). */
  private loadInstruments(): void {
    this.collectionsApi
      .instruments(this.resourceId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (list) => this.instruments.set(list.map((ci) => this.instrumentOption(ci))),
        error: () => this.instrumentsFailed.set(true),
      });
  }

  private instrumentOption(ci: CollectionInstrument): InstrumentOption {
    const count = ci.pieceCount ?? 0;
    const pieces =
      count === 1
        ? this.t.t('shares.dialog.instruments.pieceOne')
        : this.t.t('shares.dialog.instruments.pieces', { count });
    const option = instrumentOption(ci.instrument!);
    return { ...option, label: `${option.label} · ${pieces}` };
  }

  protected get expiryOptionLabels(): { label: string; value: ExpiryOption }[] {
    return this.expiryOptions.map((o) => ({ label: this.t.t(o.labelKey), value: o }));
  }

  protected onVisibleChange(visible: boolean): void {
    this.visibleChange.emit(visible);
  }

  protected createLink(): void {
    this.phase.set('creating');
    const days = this.selectedExpiry().days;
    const expiresAt = days != null ? this.computeExpiresAt(days) : undefined;
    const instrumentIds = this.resourceType() === 'COLLECTION' ? this.selectedInstrumentIds() : [];
    this.sharesApi
      .create({ resourceType: this.resourceType(), resourceId: this.resourceId(), expiresAt, instrumentIds })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (s) => {
          this.share.set(s);
          this.phase.set('ready');
        },
        error: () => this.phase.set('error'),
      });
  }

  private computeExpiresAt(days: number): Date {
    const d = new Date();
    d.setDate(d.getDate() + days);
    return d;
  }

  protected get shareUrl(): string {
    const s = this.share();
    return s?.id ? `${window.location.origin}/share/${s.id}` : '';
  }

  protected copyLink(): void {
    navigator.clipboard.writeText(this.shareUrl).then(() => {
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 2000);
    });
  }

  protected close(): void {
    this.visibleChange.emit(false);
  }
}
