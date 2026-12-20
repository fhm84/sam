import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { outputFromObservable, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, debounceTime, map } from 'rxjs';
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

  private readonly typed = new Subject<string>();

  readonly queryChange = outputFromObservable(
    this.typed.pipe(
      map((value) => value.trim()),
      debounceTime(SEARCH_DEBOUNCE_MS),
      takeUntilDestroyed(),
    ),
  );

  protected onInput(event: Event): void {
    this.typed.next((event.target as HTMLInputElement).value);
  }
}
