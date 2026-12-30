import { AutoFocus } from '@openng/optimus-ui/autofocus';

/**
 * Optimus marks every button, select and similar field whose `autofocus` nobody set with the HTML
 * attribute, so the browser focuses the first of them when a page loads, and scrolls to it. Leave
 * the attribute to those that ask for it. Call once, before the app starts.
 *
 * Still needed as of Optimus UI 2.2.3: drop it once `[pAutoFocus]="undefined"` sets no attribute.
 */
export function onlyFocusOnRequest(): void {
  const update = AutoFocus.prototype.onAfterContentChecked;
  AutoFocus.prototype.onAfterContentChecked = function (this: AutoFocus) {
    this.autofocus ??= false;
    update.call(this);
  };
}
