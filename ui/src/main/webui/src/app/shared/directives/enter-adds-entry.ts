import { DestroyRef, Directive, ElementRef, inject } from '@angular/core';

/**
 * For a `p-autocomplete` that collects several typed entries (`[multiple]`, `[typeahead]="false"`)
 * inside a form: Enter adds the entry, or removes the focused one, and no longer submits the form
 * as well.
 */
@Directive({ selector: 'p-autocomplete[appEnterAddsEntry]' })
export class EnterAddsEntry {
  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const keepForm = (event: KeyboardEvent) => {
      if (event.key === 'Enter') event.preventDefault();
    };
    // While capturing: removing an entry stops the event before it would bubble up to here
    element.addEventListener('keydown', keepForm, { capture: true });
    inject(DestroyRef).onDestroy(() => element.removeEventListener('keydown', keepForm, { capture: true }));
  }
}
