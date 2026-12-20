import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { Toolbar } from '@openng/optimus-ui/toolbar';

/**
 * A page's title bar: heading and subtitle on the left, the page's actions (search, filters,
 * "New") projected on the right.
 *
 * ```html
 * <app-page-header [title]="'persons.title' | translate" [subtitle]="'persons.subtitle' | translate">
 *   <app-search-input … />
 *   <p-button … />
 * </app-page-header>
 * ```
 */
@Component({
  selector: 'app-page-header',
  imports: [Toolbar],
  template: `
    <p-toolbar>
      <ng-template #start>
        <div class="flex flex-col gap-0.5">
          <h1 class="m-0 text-2xl font-semibold text-[var(--sam-text)]">{{ title() }}</h1>
          @if (subtitle()) {
            <p class="m-0 text-sm text-[var(--sam-text-muted)]">{{ subtitle() }}</p>
          }
        </div>
      </ng-template>
      <ng-template #end>
        <div class="page-header-actions flex flex-wrap items-center justify-end gap-2">
          <ng-content />
        </div>
      </ng-template>
    </p-toolbar>
  `,
  // A page without actions gets no empty end group: on a phone it would wrap below the title
  // and add the toolbar's gap as blank space
  styles: `
    :host ::ng-deep .p-toolbar-end:has(> .page-header-actions:empty) {
      display: none;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageHeader {
  /** Already translated. */
  readonly title = input.required<string>();
  /** Already translated; left out when empty. */
  readonly subtitle = input<string>('');
}
