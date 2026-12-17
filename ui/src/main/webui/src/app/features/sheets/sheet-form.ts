import { Component, computed, inject, Input, OnInit, signal, ChangeDetectionStrategy } from '@angular/core';
import { AbstractControl, FormControl, FormGroup, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { FloatLabel } from '@openng/optimus-ui/floatlabel';
import { InputText } from '@openng/optimus-ui/inputtext';
import { InputNumber } from '@openng/optimus-ui/inputnumber';
import { Textarea } from '@openng/optimus-ui/textarea';
import { Select } from '@openng/optimus-ui/select';
import { AutoComplete, AutoCompleteCompleteEvent, AutoCompleteSelectEvent } from '@openng/optimus-ui/autocomplete';
import { Button } from '@openng/optimus-ui/button';
import { Dialog } from '@openng/optimus-ui/dialog';
import { Tooltip } from '@openng/optimus-ui/tooltip';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { SheetsApiService, PersonsApiService, CollectionsApiService } from '../../core/api';
import { convertEmptyStringsToNull } from '../../shared/utils/object.utils';
import { CreateSheetMusic, GemaReportable, Genre, Person, RightsStatus, SheetCollection, SheetMusic, Style, Tonality } from '../../model/datamodels';
import { finalize, map, Observable } from 'rxjs';
import { BaseForm } from '../../shared/base/base-form';
import { DIFFICULTY_LEVELS, FETCH_ALL_SIZE, GEMA_REPORTABLE_VALUES, GENRES, RIGHTS_STATUSES, STYLES, TONALITIES } from '../../shared/constants';
import { PersonForm } from '../persons/person-form';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

/** A result of the person search, or the "create" entry offered when none has the typed name. */
export type PersonOption = Person & { create?: boolean };

/** A composer or arranger field: a person, text typed but not (yet) chosen, or empty. */
type PersonValue = PersonOption | string | null;

/** Typed text that is neither chosen from the list nor created is invalid; it stays visible. */
export function chosenPerson(control: AbstractControl<PersonValue>): ValidationErrors | null {
  const value = control.value;
  if (typeof value === 'string') return value.trim() ? { personNotChosen: true } : null;
  return value && !value.id ? { personNotChosen: true } : null;
}

function sameName(name: string | undefined, typed: string): boolean {
  return !!name && name.trim().toLowerCase() === typed.trim().toLowerCase();
}

/** The person to save, if the field holds one from the catalogue. */
function personOf(value: PersonValue): Person | null {
  return value && typeof value === 'object' && value.id ? value : null;
}

@Component({
  selector: 'app-sheet-form',
  imports: [ReactiveFormsModule, FloatLabel, InputText, InputNumber, Textarea, Select, AutoComplete, Button, Dialog, Tooltip, TranslatePipe, PersonForm],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './sheet-form.html',
})
export class SheetForm extends BaseForm<SheetMusic, SheetMusic> implements OnInit {
  private readonly api = inject(SheetsApiService);
  private readonly personsApi = inject(PersonsApiService);
  private readonly collectionsApi = inject(CollectionsApiService);

  @Input() sheet: SheetMusic | null = null;

  /** Server-side search results for the composer and arranger fields. */
  protected readonly personSuggestions = signal<PersonOption[]>([]);
  protected readonly collections = signal<SheetCollection[]>([]);

  protected showPersonDialog = false;
  protected personDialogTarget: 'composer' | 'arranger' = 'composer';
  /** The name typed into the field the "+" belongs to, to start the new person with. */
  protected personDialogName = '';
  /** The latest person search: replies to earlier ones are dropped. */
  private personQuery = '';
  /** Fields whose "create" entry is being saved, so a second click creates nobody twice. */
  private readonly creatingPerson = new Set<'composer' | 'arranger'>();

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
    title: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    subtitle: new FormControl('', { nonNullable: true }),
    composer: new FormControl<PersonValue>(null, { validators: [chosenPerson] }),
    arranger: new FormControl<PersonValue>(null, { validators: [chosenPerson] }),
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

  getEntity = () => this.sheet;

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
  }

  openPersonDialog(target: 'composer' | 'arranger'): void {
    const typed = this.form.controls[target].value;
    this.personDialogTarget = target;
    this.personDialogName = typeof typed === 'string' ? typed.trim() : '';
    this.showPersonDialog = true;
  }

  /** Searches the catalogue; without a person of exactly the typed name, offers to create one. */
  onPersonSearch(event: AutoCompleteCompleteEvent): void {
    const query = event.query.trim();
    this.personQuery = query;
    this.personsApi.find({ name: query || undefined, size: 20 })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          // A reply to an older keystroke would bring back results, or a create entry, for a half-typed name
          if (query !== this.personQuery) return;
          const people: PersonOption[] = res.data ?? [];
          const exact = people.some((p) => sameName(p.name, query));
          this.personSuggestions.set(query && !exact ? [...people, { name: query, create: true }] : people);
        },
        error: () => {
          if (query === this.personQuery) this.personSuggestions.set([]);
        },
      });
  }

  /** Leaving the field with the exact name of a listed person chooses that person. */
  onPersonBlur(target: 'composer' | 'arranger'): void {
    const control = this.form.controls[target];
    const typed = control.value;
    if (typeof typed !== 'string' || !typed.trim()) return;
    const match = this.personSuggestions().find((p) => !p.create && p.id && sameName(p.name, typed));
    if (match) control.setValue(match);
  }

  /** Choosing the "create" entry adds the person to the catalogue and puts them in the field. */
  onPersonSelect(event: AutoCompleteSelectEvent, target: 'composer' | 'arranger'): void {
    const option = event.value as PersonOption;
    if (!option.create || !option.name || this.creatingPerson.has(target)) return;
    const control = this.form.controls[target];
    this.creatingPerson.add(target);
    // Not offered again while the person is being created
    this.personSuggestions.update((list) => list.filter((p) => p !== option));
    this.personsApi.create({ name: option.name })
      .pipe(
        finalize(() => this.creatingPerson.delete(target)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        // Only if the user hasn't chosen someone else meanwhile
        next: (person) => {
          if (control.value === option) control.setValue(person);
        },
        // The error interceptor shows the toast; the typed name stays to try again
        error: () => {
          if (control.value === option) control.setValue(option.name ?? '');
        },
      });
  }

  onPersonCreated(person: Person): void {
    this.form.controls[this.personDialogTarget].setValue(person);
    this.showPersonDialog = false;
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
      ? this.api.update(this.sheet!.id!, { ...payload, id: this.sheet!.id } as SheetMusic).pipe(
          map(() => ({ ...payload, id: this.sheet!.id }) as SheetMusic),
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
