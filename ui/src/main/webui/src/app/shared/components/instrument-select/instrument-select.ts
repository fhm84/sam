import { ChangeDetectionStrategy, Component, forwardRef, inject, input, OnInit, output, signal, viewChild } from '@angular/core';
import { ControlValueAccessor, FormsModule, NG_VALUE_ACCESSOR } from '@angular/forms';
import { Select } from '@openng/optimus-ui/select';
import { InstrumentOptionsService } from '../../../core/instrument-options.service';
import { Instrument } from '../../../model/datamodels';
import { BestMatchFirst } from '../../directives/best-match-first';

/**
 * A searchable select of all instruments; its value is the instrument's ID. Works with
 * `formControlName` and `ngModel`, and inside `p-floatlabel` (give the label `for` = `inputId`).
 * The search lists the best match first and knows the aliases. The catalogue comes from {@link InstrumentOptionsService}, so forms don't each fetch it.
 */
@Component({
  selector: 'app-instrument-select',
  imports: [BestMatchFirst, FormsModule, Select],
  template: `
    <p-select
      appBestMatchFirst
      [inputId]="inputId()"
      [options]="instruments.options()"
      optionLabel="label"
      optionValue="value"
      [filter]="true"
      filterBy="label,aliases"
      [showClear]="showClear()"
      [loading]="instruments.loading()"
      [placeholder]="placeholder()"
      [appendTo]="appendTo()"
      [disabled]="disabled()"
      styleClass="w-full"
      [ngModel]="value()"
      [ngModelOptions]="{ standalone: true }"
      (ngModelChange)="choose($event)"
      (onBlur)="onTouched()"
      (keydown)="collectTyped($event)"
      (onShow)="searchTyped()"
    />
  `,
  host: { class: 'block' },
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => InstrumentSelect), multi: true }],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InstrumentSelect implements ControlValueAccessor, OnInit {
  protected readonly instruments = inject(InstrumentOptionsService);

  private readonly select = viewChild.required(Select);

  readonly inputId = input<string>();
  readonly placeholder = input<string>();
  readonly showClear = input(false);
  readonly appendTo = input<'body' | null>('body');

  /** The user chose an instrument: for what a form fills in from it. */
  readonly chosen = output<Instrument | null>();

  protected readonly value = signal<string | null>(null);
  protected readonly disabled = signal(false);
  /** What was typed on the closed field, until the list's search field is there to take it. */
  private typed = '';
  private onChange: (id: string | null) => void = () => {};
  protected onTouched: () => void = () => {};

  ngOnInit(): void {
    this.instruments.load();
  }

  /** Puts the cursor on the field, for a form that is filled in several times in a row. */
  focus(): void {
    this.select().focus();
  }

  /**
   * Typing on the closed field opens the list, but its search field only gets the cursor a moment
   * later: without this, "horn" would search for "rn".
   */
  protected collectTyped(event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.target === this.select().filterViewChild?.nativeElement) return;
    if (event.key.length === 1 && event.key !== ' ') this.typed += event.key;
    else this.typed = '';
  }

  protected searchTyped(): void {
    const search = this.select().filterViewChild?.nativeElement as HTMLInputElement | undefined;
    if (search && this.typed) {
      search.value = this.typed;
      search.dispatchEvent(new Event('input'));
    }
    this.typed = '';
  }

  protected choose(id: string | null): void {
    this.value.set(id);
    this.onChange(id);
    this.chosen.emit(this.instruments.instruments().find((i) => i.id === id) ?? null);
  }

  writeValue(id: string | null): void {
    this.value.set(id || null);
  }

  registerOnChange(fn: (id: string | null) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(disabled: boolean): void {
    this.disabled.set(disabled);
  }
}
