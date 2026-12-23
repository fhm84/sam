import { MenuItem } from '@openng/optimus-ui/api';

/**
 * Items for a `p-splitButton`, with labels shown as text. Its menu renders a label as HTML unless
 * the item says `escape: true` (`p-menu` and `p-breadcrumb` show text by default).
 */
export function splitMenuItems(items: MenuItem[]): MenuItem[] {
  return items.map((item) => ({ ...item, escape: true }));
}
