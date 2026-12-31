import { computed, signal } from '@angular/core';

import { SheetMusicSearchResult } from '../../../model/datamodels';

/** As many sheets as the server adds to a collection or exports in one go. */
export const MAX_SELECTED = 200;

/**
 * The sheets chosen for a bulk action, in the order they were chosen. They stay chosen on other
 * pages and under other filters, so a programme can be put together from several searches.
 */
export class SheetSelection {
  private readonly chosen = signal<ReadonlySet<string>>(new Set());

  readonly ids = computed(() => [...this.chosen()]);
  readonly count = computed(() => this.chosen().size);
  readonly tooMany = computed(() => this.count() > MAX_SELECTED);

  has(sheet: SheetMusicSearchResult): boolean {
    return this.chosen().has(sheet.id!);
  }

  toggle(sheet: SheetMusicSearchResult): void {
    this.set([sheet], !this.has(sheet));
  }

  /** Chooses all of these sheets, or none of them; the others stay as they are. */
  set(sheets: SheetMusicSearchResult[], chosen: boolean): void {
    this.chosen.update((before) => {
      const after = new Set(before);
      for (const { id } of sheets) {
        if (chosen) after.add(id!);
        else after.delete(id!);
      }
      return after;
    });
  }

  /** For a sheet that no longer exists. */
  drop(id: string): void {
    this.set([{ id } as SheetMusicSearchResult], false);
  }

  clear(): void {
    this.chosen.set(new Set());
  }
}
