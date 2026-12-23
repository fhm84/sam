import { ChangeDetectionStrategy, Component, effect, ElementRef, input, viewChild } from '@angular/core';
import { outputFromObservable, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, debounceTime, map, tap } from 'rxjs';
import { IconField } from '@openng/optimus-ui/iconfield';
import { InputIcon } from '@openng/optimus-ui/inputicon';
import { InputText } from '@openng/optimus-ui/inputtext';

/** Milliseconds of no typing before `queryChange` fires. */
export const SEARCH_DEBOUNCE_MS = 300;

/**
 * A search field with the search icon. Emits `queryChange` with the trimmed text once typing has
 * paused, so a page can load straight from the event. The same text again emits again: after a
 * failed request, retyping the query is how the user retries.
 *
 * (Not named `search`: that is also a native DOM event, which Angular would bind as well.)
 */
@Component({
  selector: 'app-search-input',
  imports: [IconField, InputIcon, InputText],
  template: `
    <p-iconfield>
      <p-inputicon styleClass="pi pi-search" />
      <input
        #field
        pInputText
        type="text"
        [placeholder]="placeholder()"
        [attr.aria-label]="placeholder() || null"
        [attr.data-testid]="testId()"
        (input)="onInput($event)"
      />
    </p-iconfield>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SearchInput {
  readonly placeholder = input('');
  /** `data-testid` of the input itself. */
  readonly testId = input<string | null>(null);

  /**
   * The text shown, for a page that restores or resets its search. Text the user is typing stays as
   * it is: getting back what `queryChange` just sent (trimmed) changes nothing.
   */
  readonly value = input('');

  private readonly field = viewChild.required<ElementRef<HTMLInputElement>>('field');
  private shown = '';
  private readonly typed = new Subject<string>();

  readonly queryChange = outputFromObservable(
    this.typed.pipe(
      map((value) => value.trim()),
      debounceTime(SEARCH_DEBOUNCE_MS),
      // Before the page hears of it, which may hand it back through `value` right away
      tap((text) => (this.shown = text)),
      takeUntilDestroyed(),
    ),
  );

  constructor() {
    effect(() => {
      const value = this.value();
      if (value === this.shown) return;
      this.shown = value;
      this.field().nativeElement.value = value;
    });
  }

  protected onInput(event: Event): void {
    this.typed.next((event.target as HTMLInputElement).value);
  }
}
