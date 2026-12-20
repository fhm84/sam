import { ChangeDetectionStrategy, Component, forwardRef, inject, input, OnInit, signal } from '@angular/core';
import { ControlValueAccessor, FormsModule, NG_VALUE_ACCESSOR } from '@angular/forms';
import { Select } from '@openng/optimus-ui/select';
import { InstrumentOptionsService } from '../../../core/instrument-options.service';

/**
 * A searchable select of all instruments; its value is the instrument's ID. Works with
 * `formControlName` and `ngModel`, and inside `p-floatlabel` (give the label `for` = `inputId`).
 * The catalogue comes from {@link InstrumentOptionsService}, so forms don't each fetch it.
 */
@Component({
  selector: 'app-instrument-select',
  imports: [FormsModule, Select],
  template: `
    <p-select
      [inputId]="inputId()"
      [options]="instruments.options()"
      optionLabel="label"
      optionValue="value"
      [filter]="true"
      filterBy="label"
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
    />
  `,
  host: { class: 'block' },
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => InstrumentSelect), multi: true }],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InstrumentSelect implements ControlValueAccessor, OnInit {
  protected readonly instruments = inject(InstrumentOptionsService);

  readonly inputId = input<string>();
  readonly placeholder = input<string>();
  readonly showClear = input(false);
  readonly appendTo = input<'body' | null>('body');

  protected readonly value = signal<string | null>(null);
  protected readonly disabled = signal(false);
  private onChange: (id: string | null) => void = () => {};
  protected onTouched: () => void = () => {};

  ngOnInit(): void {
    this.instruments.load();
  }

  protected choose(id: string | null): void {
    this.value.set(id);
    this.onChange(id);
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
