import { ChangeDetectionStrategy, Component } from '@angular/core';

import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';

/** Stands below a field the AI filled in without being sure. */
@Component({
  selector: 'app-classification-check-hint',
  imports: [TranslatePipe],
  template: `<i class="pi pi-question-circle" aria-hidden="true"></i> {{ 'classification.check' | translate }}`,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'flex pt-1 items-center gap-1.5 text-xs text-[var(--p-orange-600)] dark:text-[var(--p-orange-400)]',
    'data-testid': 'check-hint',
  },
})
export class CheckHint {}
