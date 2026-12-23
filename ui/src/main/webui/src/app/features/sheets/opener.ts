import { Location } from '@angular/common';
import { inject } from '@angular/core';
import { Router } from '@angular/router';

/**
 * Navigation `state` for a page that returns to where it was opened (the form, a sheet's page).
 * It stays with the entry in the browser's history, so it survives a reload of that page.
 */
export const OPENED_IN_APP = { openedInApp: true };

/** The state to pass on when a page puts another one in its own place (`replaceUrl`). */
export function openerState(location: Location): typeof OPENED_IN_APP | undefined {
  const state = location.getState() as Partial<typeof OPENED_IN_APP> | null;
  return state?.openedInApp ? OPENED_IN_APP : undefined;
}

/**
 * Leaves the page: back to the one that opened it with {@link OPENED_IN_APP}, which its address
 * restores as it was. Opened another way (a link, a new tab), it goes to `fallback`.
 * Call in an injection context.
 */
export function injectLeavePage(): (fallback: string[]) => void {
  const location = inject(Location);
  const router = inject(Router);
  return (fallback) => {
    if (openerState(location)) location.back();
    else router.navigate(fallback);
  };
}
