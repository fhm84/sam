import { Directive, effect, inject, input, untracked } from '@angular/core';
import { Dialog } from '@openng/optimus-ui/dialog';

/**
 * Lets Escape close a `p-dialog` whenever its close button could. Optimus decides that once, when
 * the dialog opens: one that opens while loading would never react to Escape, and one that blocks
 * closing later (while saving) would still close. Use it with `[closable]`.
 */
@Directive({ selector: 'p-dialog[appEscapeWhenClosable]' })
export class EscapeWhenClosable {
  readonly closable = input.required<boolean>();

  constructor() {
    const dialog = inject(Dialog);
    effect(() => {
      const closable = this.closable();
      dialog.unbindDocumentEscapeListener();
      // Without a container the dialog isn't open yet; Optimus adds the listener when it opens
      if (closable && untracked(dialog.container)) dialog.bindDocumentEscapeListener();
    });
  }
}
