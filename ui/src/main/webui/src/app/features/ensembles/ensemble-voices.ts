import {
  Component,
  inject,
  OnChanges,
  signal,
  ChangeDetectionStrategy,
  DestroyRef,
  input
} from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { TableModule } from '@openng/optimus-ui/table';
import { Dialog } from '@openng/optimus-ui/dialog';
import { ConfirmationService, MenuItem, MessageService } from '@openng/optimus-ui/api';
import { Button } from '@openng/optimus-ui/button';
import { Tag } from '@openng/optimus-ui/tag';
import { Tooltip } from '@openng/optimus-ui/tooltip';
import { FloatLabel } from '@openng/optimus-ui/floatlabel';
import { InputText } from '@openng/optimus-ui/inputtext';
import { InputNumber } from '@openng/optimus-ui/inputnumber';
import { Checkbox } from '@openng/optimus-ui/checkbox';
import { Tabs, TabList, Tab, TabPanels, TabPanel } from '@openng/optimus-ui/tabs';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { TranslationService } from '../../core/translation.service';
import { EnsemblesApiService } from '../../core/api';
import { CreateEnsembleVoice, EnsembleVoice } from '../../model/datamodels';
import { convertEmptyStringsToNull } from '../../shared/utils/object.utils';
import { VoiceOptions } from './voice-options';
import { RowActions } from '../../shared/components/row-actions/row-actions';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

@Component({
  selector: 'app-ensemble-voices',
  imports: [
    ReactiveFormsModule,
    TableModule,
    Dialog,
    RowActions,
    Button,
    Tag,
    Tooltip,
    FloatLabel,
    InputText,
    InputNumber,
    Checkbox,
    Tabs,
    TabList,
    Tab,
    TabPanels,
    TabPanel,
    TranslatePipe,
    VoiceOptions,
  ],
  templateUrl: './ensemble-voices.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './ensemble-voices.scss',
})
export class EnsembleVoices implements OnChanges {
  private readonly destroyRef = inject(DestroyRef);

  protected readonly t = inject(TranslationService);
  private readonly api = inject(EnsemblesApiService);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly messageService = inject(MessageService);

  readonly ensembleId = input.required<string>();

  // ── Voices table ───────────────────────────────────────
  protected readonly voices = signal<EnsembleVoice[]>([]);
  protected readonly loading = signal(true);

  // ── Add dialog ─────────────────────────────────────────
  protected readonly addDialogVisible = signal(false);
  protected readonly saving = signal(false);

  protected readonly addForm = new FormGroup({
    label: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    weight: new FormControl<number | null>(null),
    required: new FormControl(false, { nonNullable: true }),
  });

  // ── Edit dialog (tabbed) ───────────────────────────────
  protected readonly editDialogVisible = signal(false);
  protected readonly editingVoice = signal<EnsembleVoice | null>(null);
  protected readonly activeTab = signal(0);

  protected readonly editForm = new FormGroup({
    weight: new FormControl<number | null>(null),
    required: new FormControl(false, { nonNullable: true }),
  });

  ngOnChanges(): void {
    if (this.ensembleId()) {
      this.loadVoices();
    }
  }

  // ── Add ───────────────────────────────────────────────
  protected openNewVoice(): void {
    this.addForm.reset({ label: '', weight: null, required: false });
    this.addDialogVisible.set(true);
  }

  protected onAdd(): void {
    if (this.addForm.invalid) return;
    const raw = convertEmptyStringsToNull(this.addForm.getRawValue()) as CreateEnsembleVoice;
    this.saving.set(true);
    this.api.createVoice(this.ensembleId(), raw).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (created) => {
        this.saving.set(false);
        this.addDialogVisible.set(false);
        this.messageService.add({
          severity: 'success',
          summary: this.t.t('ensembles.voices.messages.created'),
        });
        this.loadVoices();
        // Transition to the tabbed edit dialog, landing on the Options tab
        // so the user can immediately start adding instrument options.
        this.editingVoice.set(created);
        this.editForm.reset({ weight: created.weight ?? null, required: created.required ?? false });
        this.activeTab.set(1);
        this.editDialogVisible.set(true);
      },
      error: () => {
        this.saving.set(false);
      },
    });
  }

  // ── Edit / Options ────────────────────────────────────
  protected openEditVoice(voice: EnsembleVoice): void {
    this.editingVoice.set({ ...voice });
    this.editForm.reset({ weight: voice.weight ?? null, required: voice.required ?? false });
    this.activeTab.set(0);
    this.editDialogVisible.set(true);
  }

  protected openOptions(voice: EnsembleVoice): void {
    this.editingVoice.set({ ...voice });
    this.editForm.reset({ weight: voice.weight ?? null, required: voice.required ?? false });
    this.activeTab.set(1);
    this.editDialogVisible.set(true);
  }

  protected onUpdate(): void {
    const voice = this.editingVoice();
    if (!voice) return;
    const raw = convertEmptyStringsToNull(this.editForm.getRawValue()) as {
      weight: number | null;
      required: boolean;
    };
    const payload: EnsembleVoice = {
      label: voice.label,
      weight: raw.weight ?? undefined,
      required: raw.required,
    };
    this.saving.set(true);
    this.api.updateVoice(this.ensembleId(), voice.id!, payload)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.editDialogVisible.set(false);
          this.messageService.add({
            severity: 'success',
            summary: this.t.t('ensembles.voices.messages.updated'),
          });
          this.loadVoices();
        },
        error: () => {
          this.saving.set(false);
        },
      });
  }

  // ── Delete ────────────────────────────────────────────
  protected confirmDeleteVoice(voice: EnsembleVoice): void {
    this.confirmationService.confirm({
      message: this.t.t('ensembles.voices.delete.confirm').replace('{label}', voice.label),
      header: this.t.t('ensembles.voices.delete.header'),
      icon: 'pi pi-exclamation-triangle',
      acceptButtonStyleClass: 'p-button-danger',
      accept: () => {
        this.api.deleteVoice(this.ensembleId(), voice.id!)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({
            next: () => {
              this.messageService.add({
                severity: 'success',
                summary: this.t.t('ensembles.voices.messages.deleted'),
              });
              this.loadVoices();
            },
            error: () => {},
          });
      },
    });
  }

  protected rowMenuItems(voice: EnsembleVoice): MenuItem[] {
    return [
      { label: this.t.t('ensembles.voices.options.title'), icon: 'pi pi-cog', command: () => this.openOptions(voice) },
      { label: this.t.t('ensembles.voices.edit'), icon: 'pi pi-pencil', command: () => this.openEditVoice(voice) },
      { label: this.t.t('common.delete'), icon: 'pi pi-trash', styleClass: 'row-menu-danger', command: () => this.confirmDeleteVoice(voice) },
    ];
  }

  private loadVoices(): void {
    this.loading.set(true);
    this.api.listVoices(this.ensembleId()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (voices) => {
        this.voices.set(voices);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
      },
    });
  }
}
