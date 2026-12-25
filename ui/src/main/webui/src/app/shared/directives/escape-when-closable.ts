import { Directive, effect, inject, input, untracked } from '@angular/core';
import { Dialog } from '@openng/optimus-ui/dialog';

/**
 * Lets Escape close a `p-dialog` whenever its close button could. Optimus decides that once, when
 * the dialog opens: one that opens while loading would never react to Escape, and one that blocks
 * closing later (while saving) would still close. Use it with `[closable]`, or with
 * `[closeOnEscape]` where the close button stays but Escape would lose what was typed.
 */
@Directive({ selector: 'p-dialog[appEscapeWhenClosable]' })
export class EscapeWhenClosable {
  readonly closable = input(true);
  readonly closeOnEscape = input(true);

  constructor() {
    const dialog = inject(Dialog);
    effect(() => {
      const closes = this.closable() && this.closeOnEscape();
      dialog.unbindDocumentEscapeListener();
      // Without a container the dialog isn't open yet; Optimus adds the listener when it opens
      if (closes && untracked(dialog.container)) dialog.bindDocumentEscapeListener();
    });
  }
}
