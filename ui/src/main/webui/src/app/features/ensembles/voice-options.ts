import {
  Component,
  computed,
  inject,
  OnChanges,
  OnInit,
  signal,
  ChangeDetectionStrategy,
  DestroyRef,
  input
} from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { TableModule } from '@openng/optimus-ui/table';
import { Dialog } from '@openng/optimus-ui/dialog';
import { ConfirmationService, MenuItem, MessageService } from '@openng/optimus-ui/api';
import { Button } from '@openng/optimus-ui/button';
import { Tag } from '@openng/optimus-ui/tag';
import { Select } from '@openng/optimus-ui/select';
import { InputNumber } from '@openng/optimus-ui/inputnumber';
import { FloatLabel } from '@openng/optimus-ui/floatlabel';
import { Tooltip } from '@openng/optimus-ui/tooltip';
import { IconField } from '@openng/optimus-ui/iconfield';
import { InputIcon } from '@openng/optimus-ui/inputicon';
import { InputText } from '@openng/optimus-ui/inputtext';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { TranslationService } from '../../core/translation.service';
import { EnsemblesApiService } from '../../core/api';
import { InstrumentOptionsService } from '../../core/instrument-options.service';
import { CreateVoiceOption, Instrument, VoiceOption, VoiceOptionType } from '../../model/datamodels';
import { bestMatches } from '../../shared/utils/best-match.utils';
import { instrumentLabel } from '../../shared/utils/format.utils';
import { convertEmptyStringsToNull } from '../../shared/utils/object.utils';
import { RowActions } from '../../shared/components/row-actions/row-actions';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

@Component({
  selector: 'app-voice-options',
  imports: [
    ReactiveFormsModule,
    TableModule,
    Dialog,
    RowActions,
    Button,
    Tag,
    Select,
    InputNumber,
    FloatLabel,
    Tooltip,
    IconField,
    InputIcon,
    InputText,
    TranslatePipe,
  ],
  templateUrl: './voice-options.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './voice-options.scss',
})
export class VoiceOptions implements OnChanges, OnInit {
  private readonly destroyRef = inject(DestroyRef);

  protected readonly t = inject(TranslationService);
  private readonly api = inject(EnsemblesApiService);
  private readonly instrumentCatalogue = inject(InstrumentOptionsService);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly messageService = inject(MessageService);

  readonly ensembleId = input.required<string>();
  readonly voiceId = input.required<string>();

  // ── Options table ──────────────────────────────────────
  protected readonly options = signal<VoiceOption[]>([]);
  protected readonly loading = signal(true);

  // ── Instruments ────────────────────────────────────────
  private readonly allInstruments = this.instrumentCatalogue.instruments;
  private readonly instrumentQuery = signal('');
  protected readonly filteredInstruments = computed(() =>
    bestMatches(this.allInstruments(), this.instrumentQuery(), (i) => [instrumentLabel(i), ...(i.aliases ?? [])]),
  );

  // ── Add dialog ─────────────────────────────────────────
  protected readonly addDialogVisible = signal(false);
  protected readonly selectedInstrument = signal<Instrument | null>(null);
  protected readonly saving = signal(false);
  protected readonly typeOptions: VoiceOptionType[] = ['PRIMARY', 'ALTERNATE', 'FALLBACK'];

  protected readonly addForm = new FormGroup({
    type: new FormControl<VoiceOptionType | null>(null),
    factor: new FormControl<number | null>(null),
  });

  // ── Edit dialog ────────────────────────────────────────
  protected readonly editDialogVisible = signal(false);
  protected readonly editingOption = signal<VoiceOption | null>(null);

  protected readonly editForm = new FormGroup({
    type: new FormControl<VoiceOptionType | null>(null),
    factor: new FormControl<number | null>(null),
  });

  ngOnInit(): void {
    this.instrumentCatalogue.load();
  }

  ngOnChanges(): void {
    if (this.ensembleId() && this.voiceId()) {
      this.loadOptions();
    }
  }

  protected instrumentName(id: string): string {
    return this.allInstruments().find((i) => i.id === id)?.name ?? id;
  }

  protected instrumentTransposition(id: string): string {
    return this.allInstruments().find((i) => i.id === id)?.transposition ?? '—';
  }

  // ── Add ───────────────────────────────────────────────
  protected openNewOption(): void {
    this.selectedInstrument.set(null);
    this.instrumentQuery.set('');
    this.addForm.reset();
    this.addDialogVisible.set(true);
  }

  protected onFilterInput(event: Event): void {
    this.instrumentQuery.set((event.target as HTMLInputElement).value);
  }

  protected selectInstrument(instrument: Instrument): void {
    this.selectedInstrument.set(instrument);
  }

  protected isInstrumentSelected(instrument: Instrument): boolean {
    return this.selectedInstrument()?.id === instrument.id;
  }

  protected get canAdd(): boolean {
    return this.selectedInstrument() !== null;
  }

  protected onAdd(): void {
    if (!this.canAdd) return;
    const raw = convertEmptyStringsToNull(this.addForm.getRawValue()) as {
      type: VoiceOptionType | null;
      factor: number | null;
    };
    const payload: CreateVoiceOption = {
      instrumentId: this.selectedInstrument()!.id!,
      type: raw.type ?? undefined,
      factor: raw.factor ?? undefined,
    };
    this.saving.set(true);
    this.api.createVoiceOption(this.ensembleId(), this.voiceId(), payload)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.addDialogVisible.set(false);
          this.messageService.add({
            severity: 'success',
            summary: this.t.t('ensembles.voices.options.messages.created'),
          });
          this.loadOptions();
        },
        error: () => {
          this.saving.set(false);
        },
      });
  }

  // ── Edit ──────────────────────────────────────────────
  protected openEditOption(option: VoiceOption): void {
    this.editingOption.set({ ...option });
    this.editForm.reset({ type: option.type ?? null, factor: option.factor ?? null });
    this.editDialogVisible.set(true);
  }

  protected onUpdate(): void {
    const editing = this.editingOption();
    if (!editing) return;
    const raw = convertEmptyStringsToNull(this.editForm.getRawValue()) as {
      type: VoiceOptionType | null;
      factor: number | null;
    };
    const payload: VoiceOption = {
      instrumentId: editing.instrumentId,
      type: raw.type ?? undefined,
      factor: raw.factor ?? undefined,
    };
    this.saving.set(true);
    this.api.updateVoiceOption(this.ensembleId(), this.voiceId(), editing.id!, payload)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.editDialogVisible.set(false);
          this.messageService.add({
            severity: 'success',
            summary: this.t.t('ensembles.voices.options.messages.updated'),
          });
          this.loadOptions();
        },
        error: () => {
          this.saving.set(false);
        },
      });
  }

  // ── Delete ────────────────────────────────────────────
  protected confirmDeleteOption(option: VoiceOption): void {
    this.confirmationService.confirm({
      message: this.t.t('ensembles.voices.options.delete.confirm'),
      header: this.t.t('ensembles.voices.options.delete.header'),
      icon: 'pi pi-exclamation-triangle',
      acceptButtonStyleClass: 'p-button-danger',
      accept: () => {
        this.api.deleteVoiceOption(this.ensembleId(), this.voiceId(), option.id!)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({
            next: () => {
              this.messageService.add({
                severity: 'success',
                summary: this.t.t('ensembles.voices.options.messages.deleted'),
              });
              this.loadOptions();
            },
            error: () => {},
          });
      },
    });
  }

  protected rowMenuItems(option: VoiceOption): MenuItem[] {
    return [
      { label: this.t.t('ensembles.voices.options.edit'), icon: 'pi pi-pencil', command: () => this.openEditOption(option) },
      { label: this.t.t('common.delete'), icon: 'pi pi-trash', styleClass: 'row-menu-danger', command: () => this.confirmDeleteOption(option) },
    ];
  }

  // ── Helpers ───────────────────────────────────────────
  protected typeSeverity(type?: string): 'success' | 'warn' | 'secondary' {
    switch (type) {
      case 'PRIMARY':
        return 'success';
      case 'ALTERNATE':
        return 'warn';
      default:
        return 'secondary';
    }
  }

  private loadOptions(): void {
    this.loading.set(true);
    this.api.listVoiceOptions(this.ensembleId(), this.voiceId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (opts) => {
          this.options.set(opts);
          this.loading.set(false);
        },
        error: () => {
          this.loading.set(false);
        },
      });
  }
}
