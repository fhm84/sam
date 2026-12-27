import { Directive, inject } from '@angular/core';
import { Drawer } from '@openng/optimus-ui/drawer';
import { ZIndexUtils } from '@openng/optimus-ui/utils';

/**
 * Lets Escape close a `p-drawer` only while no dialog lies on top of it: Optimus closes both. A
 * tooltip doesn't count, unlike in the layer order Optimus keeps.
 */
@Directive({
  selector: 'p-drawer[appEscapeWhenOnTop]',
  // Listens before any dialog opened later does: that one is still there when this looks
  host: { '(document:keydown.escape)': 'onEscape($event)' },
})
export class EscapeWhenOnTop {
  private readonly drawer = inject(Drawer);

  constructor() {
    this.drawer.closeOnEscape = false;
  }

  protected onEscape(event: Event): void {
    const container = this.drawer.container;
    if (!container) return;
    const dialogs = container.ownerDocument.querySelectorAll<HTMLElement>('.p-dialog');
    const covered = [...dialogs].some((dialog) => ZIndexUtils.get(dialog) > ZIndexUtils.get(container));
    if (!covered) this.drawer.close(event);
  }
}
