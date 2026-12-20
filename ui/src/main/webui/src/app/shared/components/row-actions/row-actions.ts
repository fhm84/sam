import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { MenuItem } from '@openng/optimus-ui/api';
import { Menu } from '@openng/optimus-ui/menu';
import { Button } from '@openng/optimus-ui/button';
import { TranslatePipe } from '../../pipes/translate.pipe';

/**
 * Row-actions cell for a p-table: renders the given buttons (projected content) on
 * screens ≥640px, and collapses them into a single kebab menu (built from `items`)
 * below that. Pair with `pFrozenColumn alignFrozen="right"` on the host `<td>`/`<th>`
 * so the column stays pinned while the table scrolls horizontally.
 */
@Component({
  selector: 'app-row-actions',
  imports: [Menu, Button, TranslatePipe],
  templateUrl: './row-actions.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RowActions {
  items = input.required<MenuItem[]>();
  size = input<'small'>();
}
