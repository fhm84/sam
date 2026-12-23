import { ChangeDetectionStrategy, Component, DestroyRef, forwardRef, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, ControlValueAccessor, FormsModule, NG_VALUE_ACCESSOR, ValidationErrors } from '@angular/forms';
import { AutoComplete } from '@openng/optimus-ui/autocomplete';
import { catchError, finalize, map, Observable, of, Subject, switchMap } from 'rxjs';
import { PersonsApiService } from '../../../core/api';
import { Person } from '../../../model/datamodels';
import { TranslatePipe } from '../../pipes/translate.pipe';

/** A search result, or the "create" entry offered when nobody has the typed name. */
export type PersonOption = Person & { create?: boolean };

/** The picker's value: a person, text typed but not (yet) chosen, or empty. */
export type PersonPickerValue = PersonOption | string | null;

/** Typed text that is neither chosen from the list nor created is invalid; it stays visible. */
export function chosenPerson(control: AbstractControl<PersonPickerValue>): ValidationErrors | null {
  const value = control.value;
  if (typeof value === 'string') return value.trim() ? { personNotChosen: true } : null;
  return value && !value.id ? { personNotChosen: true } : null;
}

/** The person in the value, if it holds one from the catalogue. */
export function personOf(value: PersonPickerValue): Person | null {
  return value && typeof value === 'object' && value.id ? value : null;
}

function sameName(name: string | undefined, typed: string): boolean {
  return !!name && name.trim().toLowerCase() === typed.trim().toLowerCase();
}

/**
 * Searches the person catalogue as the user types; its value is a {@link PersonPickerValue}.
 * Works with `formControlName` and `ngModel`, and inside `p-floatlabel` (give the label `for` =
 * `inputId`). Only the latest search's answer is shown. Leaving the field with the exact name of a
 * listed person chooses that person. With `allowCreate`, a name nobody has is offered as a "create"
 * entry, which adds the person to the catalogue.
 */
@Component({
  selector: 'app-person-picker',
  imports: [FormsModule, AutoComplete, TranslatePipe],
  template: `
    <p-autocomplete
      [inputId]="inputId()"
      [suggestions]="suggestions()"
      optionLabel="name"
      [dropdown]="dropdown()"
      [dropdownAriaLabel]="'aria.showSuggestions' | translate"
      [showClear]="showClear()"
      [forceSelection]="forceSelection()"
      [minLength]="minLength()"
      [placeholder]="placeholder()"
      [appendTo]="appendTo()"
      [disabled]="disabled()"
      styleClass="w-full"
      inputStyleClass="w-full"
      [ngModel]="value()"
      [ngModelOptions]="{ standalone: true }"
      (ngModelChange)="write($event)"
      (completeMethod)="search($event.query)"
      (onSelect)="choose($event.value)"
      (onBlur)="leave()"
    >
      <ng-template #item let-person>
        @if (person.create) {
          <span class="flex items-center gap-2">
            <i class="pi pi-plus text-xs"></i>
            {{ 'persons.createNamed' | translate }} <strong>{{ person.name }}</strong>
          </span>
        } @else {
          {{ person.name }}
        }
      </ng-template>
    </p-autocomplete>
  `,
  host: { class: 'block' },
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => PersonPicker), multi: true }],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PersonPicker implements ControlValueAccessor {
  private readonly personsApi = inject(PersonsApiService);
  private readonly destroyRef = inject(DestroyRef);

  readonly inputId = input<string>();
  readonly placeholder = input<string>();
  /** Characters to type before searching; 0 also searches on focus and from the dropdown button. */
  readonly minLength = input(0);
  readonly dropdown = input(false);
  readonly showClear = input(false);
  /** Typed text that matches no listed person is cleared on leaving, so the value is a person or null. */
  readonly forceSelection = input(false);
  readonly appendTo = input<'body' | null>('body');
  /** Persons never offered, e.g. the one being merged into another. */
  readonly excludeIds = input<readonly (string | undefined)[]>([]);
  /** Offers to create a person of the typed name when nobody has it. */
  readonly allowCreate = input(false);
  /** Replaces the catalogue search, e.g. to offer only persons without a member profile. */
  readonly searchFn = input<(query: string) => Observable<Person[]>>();

  /** A person was chosen from the list, created, or matched by the typed name. */
  readonly selected = output<Person>();

  protected readonly suggestions = signal<PersonOption[]>([]);
  protected readonly value = signal<PersonPickerValue>(null);
  protected readonly disabled = signal(false);
  private readonly queries = new Subject<string>();
  /** A "create" entry is being saved, so a second click creates nobody twice. */
  private creating = false;
  private onChange: (value: PersonPickerValue) => void = () => {};
  private onTouched: () => void = () => {};

  constructor() {
    // switchMap drops the answer to an older keystroke: it would bring back results, or a
    // create entry, for a half-typed name
    this.queries
      .pipe(
        switchMap((query) =>
          this.find(query).pipe(
            map((people) => this.withCreateEntry(people, query)),
            catchError(() => of([])),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((list) => this.suggestions.set(list));
  }

  protected search(query: string): void {
    this.queries.next(query.trim());
  }

  private find(query: string): Observable<Person[]> {
    const custom = this.searchFn();
    if (custom) return custom(query);
    return this.personsApi.find({ name: query || undefined, size: 20 }).pipe(map((res) => res.data ?? []));
  }

  private withCreateEntry(people: Person[], query: string): PersonOption[] {
    const excluded = new Set(this.excludeIds());
    const listed: PersonOption[] = people.filter((p) => !excluded.has(p.id));
    const exact = listed.some((p) => sameName(p.name, query));
    return this.allowCreate() && query && !exact ? [...listed, { name: query, create: true }] : listed;
  }

  /** The autocomplete has put the chosen entry into the value; a "create" entry still needs saving. */
  protected choose(option: PersonOption): void {
    if (!option.create) {
      this.selected.emit(option);
      return;
    }
    if (!option.name || this.creating) return;
    this.creating = true;
    // Not offered again while the person is being created
    this.suggestions.update((list) => list.filter((p) => p !== option));
    this.personsApi
      .create({ name: option.name })
      .pipe(
        finalize(() => (this.creating = false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        // Only if the user hasn't chosen someone else meanwhile
        next: (person) => {
          if (this.value() !== option) return;
          this.write(person);
          this.selected.emit(person);
        },
        // The error interceptor shows the toast; the typed name stays to try again
        error: () => {
          if (this.value() === option) this.write(option.name ?? '');
        },
      });
  }

  /** Leaving the field with the exact name of a listed person chooses that person. */
  protected leave(): void {
    this.onTouched();
    const typed = this.value();
    if (typeof typed !== 'string' || !typed.trim()) return;
    const match = this.suggestions().find((p) => !p.create && p.id && sameName(p.name, typed));
    if (!match) return;
    this.write(match);
    this.selected.emit(match);
  }

  protected write(value: PersonPickerValue): void {
    this.value.set(value);
    this.onChange(value);
  }

  writeValue(value: PersonPickerValue): void {
    this.value.set(value ?? null);
  }

  registerOnChange(fn: (value: PersonPickerValue) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(disabled: boolean): void {
    this.disabled.set(disabled);
  }
}
