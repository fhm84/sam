import { DestroyRef, inject } from '@angular/core';
import { CanDeactivateFn } from '@angular/router';
import { Observable } from 'rxjs';
import { ConfirmationService } from '@openng/optimus-ui/api';

import { LoginExpiryService } from './auth/login-expiry.service';
import { TranslationService } from './translation.service';

/** A full-page form that may hold input nobody has saved yet. */
export interface UnsavedChanges {
  hasUnsavedChanges(): boolean;
}

/** For the route's `canDeactivate`: asks before leaving the page would drop unsaved changes. */
export const unsavedChangesGuard: CanDeactivateFn<UnsavedChanges> = (page) => {
  if (!page.hasUnsavedChanges()) return true;
  const confirmations = inject(ConfirmationService);
  const t = inject(TranslationService);
  // Without an answer, another navigation cancels this one, and the layout closes the question
  return new Observable<boolean>((answer) => {
    const leave = (yes: boolean) => {
      answer.next(yes);
      answer.complete();
    };
    confirmations.confirm({
      header: t.t('common.unsaved.title'),
      message: t.t('common.unsaved.message'),
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: t.t('common.unsaved.discard'),
      rejectLabel: t.t('common.unsaved.stay'),
      acceptButtonStyleClass: 'p-button-danger',
      defaultFocus: 'reject',
      accept: () => leave(true),
      reject: () => leave(false),
    });
  });
};

/**
 * Closing the tab or reloading passes no guard: there the browser asks, in its own words. Call it
 * in the page's constructor.
 */
export function warnBeforeUnload(page: UnsavedChanges): void {
  const expiry = inject(LoginExpiryService);
  const warn = (event: BeforeUnloadEvent) => {
    // Signing in again leaves the page as well, but its own message has just said what gets lost
    if (page.hasUnsavedChanges() && !expiry.expired()) event.preventDefault();
  };
  window.addEventListener('beforeunload', warn);
  inject(DestroyRef).onDestroy(() => window.removeEventListener('beforeunload', warn));
}
