import { afterNextRender, Component, computed, ElementRef, inject, OnInit, signal, ChangeDetectionStrategy, input, viewChild } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { FloatLabel } from '@openng/optimus-ui/floatlabel';
import { InputText } from '@openng/optimus-ui/inputtext';
import { InputNumber } from '@openng/optimus-ui/inputnumber';
import { Textarea } from '@openng/optimus-ui/textarea';
import { Select } from '@openng/optimus-ui/select';
import { AutoComplete } from '@openng/optimus-ui/autocomplete';
import { Button } from '@openng/optimus-ui/button';
import { Dialog } from '@openng/optimus-ui/dialog';
import { Tooltip } from '@openng/optimus-ui/tooltip';
import { EnterAddsEntry } from '../../shared/directives/enter-adds-entry';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { SheetsApiService, CollectionsApiService } from '../../core/api';
import { convertEmptyStringsToNull } from '../../shared/utils/object.utils';
import { CreateSheetMusic, GemaReportable, Genre, Person, RightsStatus, SheetCollection, SheetMusic, Style, Tonality } from '../../model/datamodels';
import { map, Observable } from 'rxjs';
import { BaseForm } from '../../shared/base/base-form';
import { DIFFICULTY_LEVELS, FETCH_ALL_SIZE, GEMA_REPORTABLE_VALUES, GENRES, RIGHTS_STATUSES, STYLES, TONALITIES } from '../../shared/constants';
import { PersonForm } from '../../shared/components/person-form/person-form';
import { chosenPerson, PersonPicker, PersonPickerValue, personOf } from '../../shared/components/person-picker/person-picker';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

/** The fields that aren't among the usual ones, by the group they stand in. */
const GROUP_FIELDS = {
  edition: ['subtitle', 'edition', 'durationMinutes', 'durationSeconds', 'difficultyLevel', 'tempo', 'tonality', 'yearOfComposition', 'source'],
  rights: ['rightsStatus', 'gemaReportable', 'gemaWorkNumber', 'iswc', 'copyright', 'originalBy', 'publisherIpi', 'arrangementPublisher', 'arrangementRightsUntil'],
  notes: ['tags', 'additionalNotes'],
} as const;
type FieldGroup = keyof typeof GROUP_FIELDS;

/**
 * The form of a piece: the usual fields first, the others in groups to open. A group with content is
 * open from the start, so nothing that is filled in stays hidden.
 */
@Component({
  selector: 'app-sheet-form',
  imports: [NgTemplateOutlet, ReactiveFormsModule, FloatLabel, InputText, InputNumber, Textarea, Select, AutoComplete, EnterAddsEntry, Button, Dialog, Tooltip, TranslatePipe, PersonForm, PersonPicker],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './sheet-form.html',
  // As many columns as have the room for their labels, up to three
  styles: `
    .field-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, max(16rem, 30%)), 1fr));
      align-items: start;
      gap: 1.25rem 1rem;
    }
  `,
})
export class SheetForm extends BaseForm<SheetMusic, SheetMusic> implements OnInit {
  private readonly api = inject(SheetsApiService);
  private readonly collectionsApi = inject(CollectionsApiService);

  readonly sheet = input<SheetMusic | null>(null);

  protected readonly collections = signal<SheetCollection[]>([]);

  protected readonly openGroups = signal<ReadonlySet<FieldGroup>>(new Set());

  protected readonly showPersonDialog = signal(false);
  protected personDialogTarget: 'composer' | 'arranger' = 'composer';
  /** The name typed into the field the "+" belongs to, to start the new person with. */
  protected readonly personDialogName = signal('');

  protected readonly genreOptions = computed(() =>
    GENRES.map((g) => ({ label: this.t.t(`sheets.genres.${g}`), value: g })),
  );

  protected readonly styleOptions = computed(() =>
    STYLES.map((s) => ({ label: this.t.t(`sheets.styles.${s}`), value: s })),
  );

  protected readonly difficultyOptions = computed(() =>
    DIFFICULTY_LEVELS.map((key, i) => ({ label: this.t.t(`sheets.difficultyLevels.${key}`), value: i + 1 })),
  );

  protected readonly rightsStatusOptions = computed(() =>
    RIGHTS_STATUSES.map((r) => ({ label: this.t.t(`sheets.rightsStatuses.${r}`), value: r })),
  );

  protected readonly gemaReportableOptions = computed(() =>
    GEMA_REPORTABLE_VALUES.map((g) => ({ label: this.t.t(`sheets.gemaReportableValues.${g}`), value: g })),
  );

  protected readonly tonalityOptions = computed(() =>
    TONALITIES.map((t) => ({ label: this.t.t(`sheets.tonalities.${t}`), value: t })),
  );

  readonly form = new FormGroup({
    // Not only spaces either: the server refuses those
    title: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.pattern(/\S/)] }),
    subtitle: new FormControl('', { nonNullable: true }),
    composer: new FormControl<PersonPickerValue>(null, { validators: [chosenPerson] }),
    arranger: new FormControl<PersonPickerValue>(null, { validators: [chosenPerson] }),
    genre: new FormControl<Genre | null>(null),
    style: new FormControl<Style | null>(null),
    yearOfComposition: new FormControl<number | null>(null),
    publisher: new FormControl('', { nonNullable: true }),
    difficultyLevel: new FormControl<number | null>(null),
    durationMinutes: new FormControl<number | null>(null),
    durationSeconds: new FormControl<number | null>(null),
    tempo: new FormControl<number | null>(null),
    tonality: new FormControl<Tonality | null>(null),
    edition: new FormControl('', { nonNullable: true }),
    copyright: new FormControl('', { nonNullable: true }),
    rightsStatus: new FormControl<RightsStatus | null>(null),
    gemaReportable: new FormControl<GemaReportable | null>(null),
    arrangementPublisher: new FormControl('', { nonNullable: true }),
    arrangementRightsUntil: new FormControl<number | null>(null),
    originalBy: new FormControl('', { nonNullable: true }),
    publisherIpi: new FormControl('', { nonNullable: true }),
    gemaWorkNumber: new FormControl('', { nonNullable: true }),
    iswc: new FormControl('', { nonNullable: true }),
    additionalNotes: new FormControl('', { nonNullable: true }),
    source: new FormControl('', { nonNullable: true }),
    tags: new FormControl<string[]>([], { nonNullable: true }),
    collectionId: new FormControl<string | null>(null),
  });

  private readonly titleInput = viewChild<ElementRef<HTMLInputElement>>('titleInput');

  constructor() {
    super();
    // A new sheet starts with its title
    afterNextRender(() => {
      if (!this.isEdit) this.titleInput()?.nativeElement.focus({ preventScroll: true });
    });
  }

  getEntity = () => this.sheet();

  ngOnInit(): void {
    if (!this.isEdit) {
      this.collectionsApi.find({ size: FETCH_ALL_SIZE })
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((res) => {
          this.collections.set(res.data ?? []);
        });
    }
  }

  patchFormValues(s: SheetMusic): void {
    // eslint-disable-next-line no-restricted-syntax -- the model types Duration as long, the wire carries an ISO string
    const { minutes, seconds } = parseDuration(s.duration as unknown as string | undefined);
    this.form.patchValue({
      title: s.title,
      subtitle: s.subtitle ?? '',
      composer: s.composer ?? null,
      arranger: s.arranger ?? null,
      genre: s.genre ?? null,
      style: s.style ?? null,
      yearOfComposition: s.yearOfComposition ?? null,
      publisher: s.publisher ?? '',
      difficultyLevel: s.difficultyLevel ?? null,
      durationMinutes: minutes,
      durationSeconds: seconds,
      tempo: s.tempo ?? null,
      tonality: s.tonality ?? null,
      edition: s.edition ?? '',
      copyright: s.copyright ?? '',
      rightsStatus: s.rightsStatus ?? null,
      gemaReportable: s.gemaReportable ?? null,
      arrangementPublisher: s.arrangementPublisher ?? '',
      arrangementRightsUntil: s.arrangementRightsUntil ?? null,
      originalBy: s.originalBy ?? '',
      publisherIpi: s.publisherIpi ?? '',
      gemaWorkNumber: s.gemaWorkNumber ?? '',
      iswc: s.iswc ?? '',
      additionalNotes: s.additionalNotes ?? '',
      source: s.source ?? '',
      tags: s.tags ?? [],
    });
    this.openFilledGroups();
  }

  protected override resetForm(): void {
    super.resetForm();
    this.openFilledGroups();
  }

  private openFilledGroups(): void {
    const values = this.form.getRawValue();
    const filled = (field: keyof typeof values): boolean => {
      const value = values[field];
      return Array.isArray(value) ? value.length > 0 : value !== null && value !== '';
    };
    const groups = Object.keys(GROUP_FIELDS) as FieldGroup[];
    this.openGroups.set(new Set(groups.filter((group) => GROUP_FIELDS[group].some(filled))));
  }

  protected toggleGroup(group: FieldGroup): void {
    const open = new Set(this.openGroups());
    if (!open.delete(group)) open.add(group);
    this.openGroups.set(open);
  }

  openPersonDialog(target: 'composer' | 'arranger'): void {
    const typed = this.form.controls[target].value;
    this.personDialogTarget = target;
    this.personDialogName.set(typeof typed === 'string' ? typed.trim() : '');
    this.showPersonDialog.set(true);
  }

  onPersonCreated(person: Person): void {
    this.form.controls[this.personDialogTarget].setValue(person);
    this.showPersonDialog.set(false);
  }

  buildSaveRequest(): Observable<SheetMusic> {
    const raw = this.form.getRawValue();
    const composer = personOf(raw.composer);
    const arranger = personOf(raw.arranger);

    const payload: CreateSheetMusic = convertEmptyStringsToNull({
      title: raw.title,
      subtitle: raw.subtitle,
      composer: composer ? { id: composer.id, name: composer.name } : undefined,
      arranger: arranger ? { id: arranger.id, name: arranger.name } : undefined,
      genre: raw.genre ?? undefined,
      style: raw.style ?? undefined,
      yearOfComposition: raw.yearOfComposition ?? undefined,
      publisher: raw.publisher,
      difficultyLevel: raw.difficultyLevel ?? undefined,
      // eslint-disable-next-line no-restricted-syntax -- the model types Duration as long, the wire carries an ISO string
      duration: buildDuration(raw.durationMinutes, raw.durationSeconds) as unknown as never,
      tempo: raw.tempo ?? undefined,
      tonality: raw.tonality ?? undefined,
      edition: raw.edition,
      copyright: raw.copyright,
      rightsStatus: raw.rightsStatus ?? undefined,
      gemaReportable: raw.gemaReportable ?? undefined,
      arrangementPublisher: raw.arrangementPublisher,
      arrangementRightsUntil: raw.arrangementRightsUntil ?? undefined,
      originalBy: raw.originalBy,
      publisherIpi: raw.publisherIpi,
      gemaWorkNumber: raw.gemaWorkNumber,
      iswc: raw.iswc,
      additionalNotes: raw.additionalNotes,
      source: raw.source,
      tags: raw.tags.length > 0 ? raw.tags : undefined,
      collectionId: !this.isEdit && raw.collectionId ? raw.collectionId : undefined,
    });

    return this.isEdit
      ? this.api.update(this.sheet()!.id!, { ...payload, id: this.sheet()!.id } as SheetMusic).pipe(
          map(() => ({ ...payload, id: this.sheet()!.id }) as SheetMusic),
        )
      : this.api.create(payload);
  }
}

function parseDuration(iso: string | undefined): { minutes: number | null; seconds: number | null } {
  if (!iso) return { minutes: null, seconds: null };
  const match = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?/);
  if (!match) return { minutes: null, seconds: null };
  const h = parseInt(match[1] ?? '0', 10);
  const m = parseInt(match[2] ?? '0', 10);
  const s = Math.round(parseFloat(match[3] ?? '0'));
  return { minutes: h * 60 + m, seconds: s };
}

function buildDuration(minutes: number | null, seconds: number | null): string | undefined {
  const totalSeconds = (minutes ?? 0) * 60 + (seconds ?? 0);
  if (totalSeconds <= 0) return undefined;
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return s > 0 ? `PT${m}M${s}S` : `PT${m}M`;
}
