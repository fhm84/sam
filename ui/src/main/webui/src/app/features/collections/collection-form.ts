import { Component, computed, inject, OnInit, signal, ChangeDetectionStrategy, input } from '@angular/core';
import { AbstractControl, FormControl, FormGroup, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { FloatLabel } from '@openng/optimus-ui/floatlabel';
import { InputNumber } from '@openng/optimus-ui/inputnumber';
import { InputText } from '@openng/optimus-ui/inputtext';
import { Textarea } from '@openng/optimus-ui/textarea';
import { Select } from '@openng/optimus-ui/select';
import { DatePicker } from '@openng/optimus-ui/datepicker';
import { fromLocalDateString, fromLocalTimeString, toLocalDateString, toLocalTimeString } from '../../shared/utils/date.utils';
import { Button } from '@openng/optimus-ui/button';
import { Tooltip } from '@openng/optimus-ui/tooltip';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { CollectionsApiService, EnsemblesApiService } from '../../core/api';
import { convertEmptyStringsToNull } from '../../shared/utils/object.utils';
import { durationSeconds } from '../../shared/utils/format.utils';
import { CollectionType, CollectionVisibility, Ensemble, SheetCollection } from '../../model/datamodels';
import { map, Observable } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { BaseForm } from '../../shared/base/base-form';
import { TranslationService } from '../../core/translation.service';
import { AuthService } from '../../core/auth/auth.service';
import { MyAccessService } from '../../core/auth/my-access.service';

/** What the form offers; releasing to the ensemble is its own, confirmed step on the collection's page. */
const VISIBILITIES: CollectionVisibility[] = ['ADMINS_ONLY', 'PRIVATE'];

/** The visibility window may not end before it starts (both days count, so one day is fine). */
function windowOrder(group: AbstractControl): ValidationErrors | null {
  const from = group.get('visibleFrom')?.value as Date | null;
  const until = group.get('visibleUntil')?.value as Date | null;
  return from && until && toLocalDateString(until) < toLocalDateString(from) ? { windowOrder: true } : null;
}

export const COVER_COLORS = [
  '#ef4444', '#f97316', '#eab308', '#22c55e',
  '#3b82f6', '#8b5cf6', '#ec4899', '#6b7280',
];

@Component({
  selector: 'app-collection-form',
  imports: [ReactiveFormsModule, FloatLabel, InputNumber, InputText, Textarea, Select, DatePicker, Button, Tooltip, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './collection-form.html',
})
export class CollectionForm extends BaseForm<SheetCollection> implements OnInit {
  private readonly api = inject(CollectionsApiService);
  private readonly ensemblesApi = inject(EnsemblesApiService);
  private readonly i18n = inject(TranslationService);

  private readonly auth = inject(AuthService);
  private readonly myAccess = inject(MyAccessService);
  private readonly allEnsembles = signal<Ensemble[]>([]);
  /** A conductor picks only from the ensembles they conduct (the server checks it again). */
  protected readonly ensembles = computed(() =>
    this.auth.canWrite()
      ? this.allEnsembles()
      : this.allEnsembles().filter((e) => this.myAccess.conductorOf().has(e.id!)),
  );

  readonly collection = input<SheetCollection | null>(null);

  protected readonly coverColors = COVER_COLORS;
  /** Where the empty time picker opens, rather than at the current time, so its steps hit round times. */
  protected readonly usualStart = fromLocalTimeString('19:00');

  protected readonly typeOptions = computed<{ label: string; value: CollectionType }[]>(() => {
    void this.i18n.version();
    return [
      { label: this.i18n.t('collections.types.FOLDER'), value: 'FOLDER' },
      { label: this.i18n.t('collections.types.SETLIST'), value: 'SETLIST' },
    ];
  });

  /** A released collection keeps its visibility and ensemble here; the release is withdrawn on its page. */
  protected readonly released = signal(false);

  protected readonly visibilityOptions = computed(() => {
    void this.i18n.version();
    const offered: CollectionVisibility[] = this.released() ? ['WHOLE_ENSEMBLE'] : VISIBILITIES;
    return offered.map((v) => ({ label: this.i18n.t(`collections.visibility.${v}`), value: v }));
  });

  readonly form = new FormGroup({
    name: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    description: new FormControl('', { nonNullable: true }),
    type: new FormControl<CollectionType | null>(null),
    date: new FormControl<Date | null>(null),
    startTime: new FormControl<Date | null>(null),
    venue: new FormControl('', { nonNullable: true }),
    changeoverSeconds: new FormControl<number | null>(null),
    visibility: new FormControl<CollectionVisibility>('ADMINS_ONLY', { nonNullable: true }),
    coverColor: new FormControl<string | null>(null),
    ensembleId: new FormControl<string | null>(null),
    visibleFrom: new FormControl<Date | null>(null),
    visibleUntil: new FormControl<Date | null>(null),
  }, { validators: windowOrder });

  protected windowEndsBeforeStart(): boolean {
    return this.form.hasError('windowOrder');
  }

  protected get isSetlist(): boolean {
    return this.form.controls.type.value === 'SETLIST';
  }

  ngOnInit(): void {
    this.ensemblesApi
      .find({ size: 200 })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((res) => this.allEnsembles.set(res.data ?? []));
    this.form.controls.type.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((type) => {
        if (type !== 'SETLIST') {
          this.form.controls.date.setValue(null);
          this.form.controls.startTime.setValue(null);
          this.form.controls.venue.setValue('');
          this.form.controls.changeoverSeconds.setValue(null);
        }
      });
  }

  getEntity = () => this.collection();

  patchFormValues(c: SheetCollection): void {
    this.form.patchValue({
      name: c.name,
      description: c.description ?? '',
      type: c.type ?? null,
      date: fromLocalDateString(c.date),
      startTime: fromLocalTimeString(c.startTime),
      venue: c.venue ?? '',
      changeoverSeconds: durationSeconds(c.changeover),
      visibility: c.visibility ?? 'ADMINS_ONLY',
      coverColor: c.coverColor ?? null,
      ensembleId: c.ensembleId ?? null,
      visibleFrom: fromLocalDateString(c.visibleFrom),
      visibleUntil: fromLocalDateString(c.visibleUntil),
    });
    this.released.set(c.visibility === 'WHOLE_ENSEMBLE');
    for (const control of [this.form.controls.visibility, this.form.controls.ensembleId]) {
      if (this.released()) {
        control.disable();
      } else {
        control.enable();
      }
    }
  }

  selectCoverColor(color: string): void {
    const current = this.form.controls.coverColor.value;
    this.form.controls.coverColor.setValue(current === color ? null : color);
  }


  buildSaveRequest(): Observable<void> {
    const raw = this.form.getRawValue();
    const payload = convertEmptyStringsToNull({
      name: raw.name,
      description: raw.description,
      type: raw.type ?? undefined,
      date: raw.date ? toLocalDateString(raw.date) : undefined,
      startTime: raw.startTime ? toLocalTimeString(raw.startTime) : undefined,
      venue: raw.venue.trim(),
      changeover: raw.changeoverSeconds ? `PT${raw.changeoverSeconds}S` : undefined,
      visibility: raw.visibility,
      coverColor: raw.coverColor ?? undefined,
      ensembleId: raw.ensembleId ?? undefined,
      visibleFrom: raw.visibleFrom ? toLocalDateString(raw.visibleFrom) : undefined,
      visibleUntil: raw.visibleUntil ? toLocalDateString(raw.visibleUntil) : undefined,
    }) as SheetCollection;

    return this.isEdit
      ? this.api.update(this.collection()!.id!, payload)
      : this.api.create(payload).pipe(map(() => {}));
  }
}
