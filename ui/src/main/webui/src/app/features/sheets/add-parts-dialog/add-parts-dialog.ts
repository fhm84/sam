import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  Injector,
  input,
  model,
  output,
  signal,
  untracked,
  viewChildren,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MessageService } from '@openng/optimus-ui/api';
import { Button } from '@openng/optimus-ui/button';
import { Dialog } from '@openng/optimus-ui/dialog';
import { FloatLabel } from '@openng/optimus-ui/floatlabel';
import { InputText } from '@openng/optimus-ui/inputtext';
import { Select } from '@openng/optimus-ui/select';
import { Tag } from '@openng/optimus-ui/tag';
import { InstrumentationsApiService } from '../../../core/api';
import { TranslationService } from '../../../core/translation.service';
import { Instrumentation } from '../../../model/datamodels';
import { InstrumentSelect } from '../../../shared/components/instrument-select/instrument-select';
import { CLEFS } from '../../../shared/constants';
import { EscapeWhenClosable } from '../../../shared/directives/escape-when-closable';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { isEmptyRow, NewPart, newParts, PartsRow } from './new-parts';

/**
 * Adds several parts to a sheet at once: a row per instrument with the labels of its parts
 * ("1., 2., 3."). The last row is always empty, so there is one to go on with. Parts the sheet
 * has already are shown as such and left out.
 */
@Component({
  selector: 'app-add-parts-dialog',
  imports: [
    FormsModule,
    Button,
    Dialog,
    EscapeWhenClosable,
    FloatLabel,
    InputText,
    InstrumentSelect,
    Select,
    Tag,
    TranslatePipe,
  ],
  templateUrl: './add-parts-dialog.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AddPartsDialog {
  protected readonly t = inject(TranslationService);
  private readonly api = inject(InstrumentationsApiService);
  private readonly messageService = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);

  readonly sheetId = input.required<string>();
  /** The parts the sheet has. */
  readonly existing = input<Instrumentation[]>([]);
  readonly visible = model(false);
  /** Parts were added: the page loads them again. */
  readonly added = output<void>();

  private readonly instrumentSelects = viewChildren(InstrumentSelect);
  private nextId = 0;
  protected readonly rows = signal<PartsRow[]>([this.emptyRow()]);
  protected readonly saving = signal(false);

  protected readonly clefOptions = computed(() =>
    CLEFS.map((c) => ({ label: this.t.t(`instruments.clef.${c}`), value: c })),
  );
  protected readonly parts = computed(() => newParts(this.rows(), this.existing()));
  protected readonly toSave = computed(() => [...this.parts().values()].flat().filter((part) => !part.problem));
  protected readonly untouched = computed(() => this.rows().every(isEmptyRow));
  /** Something was typed in a row whose instrument is missing: saving would lose it. */
  protected readonly instrumentMissing = computed(() => this.rows().some((row) => this.lacksInstrument(row)));

  constructor() {
    effect(() => {
      if (this.visible()) untracked(() => this.rows.set([this.emptyRow()]));
    });
  }

  protected lacksInstrument(row: PartsRow): boolean {
    return !row.instrumentId && !isEmptyRow(row);
  }

  protected change(row: PartsRow, values: Partial<PartsRow>): void {
    this.rows.update((rows) => {
      const next = rows.map((r) => (r.id === row.id ? { ...r, ...values } : r));
      return isEmptyRow(next[next.length - 1]) ? next : [...next, this.emptyRow()];
    });
  }

  protected removeRow(row: PartsRow): void {
    this.rows.update((rows) => rows.filter((r) => r.id !== row.id));
    this.focusRow(this.rows().length - 1);
  }

  /** Enter in a row's labels goes on to the next instrument. */
  protected nextRow(index: number): void {
    if (index + 1 < this.rows().length) this.focusRow(index + 1);
  }

  protected problemText(part: NewPart): string {
    return part.problem ? this.t.t(`sheets.instrumentations.addSeveral.${part.problem}`) : '';
  }

  protected save(): void {
    const parts = this.toSave();
    if (parts.length === 0 || this.instrumentMissing() || this.saving()) return;
    this.saving.set(true);
    this.api
      .createBulk(
        this.sheetId(),
        parts.map((part) => ({
          instrumentId: part.instrumentId,
          partLabel: part.label || undefined,
          clef: part.clef ?? undefined,
        })),
      )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.visible.set(false);
          this.messageService.add({
            severity: 'success',
            summary: this.t.t('sheets.instrumentations.addSeveral.saved', { count: parts.length }),
          });
          this.added.emit();
        },
        // The error interceptor shows the message; the rows stay for another try
        error: () => this.saving.set(false),
      });
  }

  private focusRow(index: number): void {
    afterNextRender(() => this.instrumentSelects()[index]?.focus(), { injector: this.injector });
  }

  private emptyRow(): PartsRow {
    return { id: this.nextId++, instrumentId: null, labels: '', clef: null };
  }
}
