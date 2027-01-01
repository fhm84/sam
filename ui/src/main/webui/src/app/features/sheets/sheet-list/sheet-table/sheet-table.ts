import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MenuItem } from '@openng/optimus-ui/api';
import { Button } from '@openng/optimus-ui/button';
import { Checkbox } from '@openng/optimus-ui/checkbox';
import { TableLazyLoadEvent, TableModule } from '@openng/optimus-ui/table';
import { Tooltip } from '@openng/optimus-ui/tooltip';

import { RowActions } from '../../../../shared/components/row-actions/row-actions';
import { LocalDatePipe } from '../../../../shared/pipes/format.pipes';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { SheetMusicSearchResult } from '../../../../model/datamodels';
import { SHEET_SORTS, SheetSort } from '../sheet-list-params';
import { SheetListView } from '../sheet-list-view';

/** The sheet list as a table, one row per sheet, paged on the server. */
@Component({
  selector: 'app-sheet-table',
  imports: [TableModule, Button, Checkbox, FormsModule, Tooltip, RowActions, LocalDatePipe, TranslatePipe],
  templateUrl: './sheet-table.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SheetTable extends SheetListView {
  readonly sort = input<SheetSort>(SHEET_SORTS[0]);
  readonly sortChange = output<SheetSort>();

  /** The order as the table takes it. A text search has its own, best match first: none then. */
  protected readonly tableSort = computed(() => ({
    field: this.showMatch() ? undefined : this.sort().replace('-', ''),
    order: this.sort().startsWith('-') ? -1 : 1,
  }));

  /** The table reports pages and clicks on its headers alike, and what it is given by its inputs. */
  protected onLazyLoad(event: TableLazyLoadEvent): void {
    const requested = `${event.sortOrder === -1 ? '-' : ''}${event.sortField}`;
    const sort = this.showMatch() ? undefined : SHEET_SORTS.find((s) => s === requested);
    if (sort && sort !== this.sort()) {
      this.sortChange.emit(sort);
    } else {
      this.changePage(event);
    }
  }

  protected rowMenuItems(sheet: SheetMusicSearchResult): MenuItem[] {
    return [
      { label: this.t.t('common.addToCollection'), icon: 'pi pi-folder-plus', command: () => this.addToCollection.emit(sheet) },
      { label: this.t.t('sheets.edit'), icon: 'pi pi-pencil', command: () => this.edit.emit(sheet) },
      { label: this.t.t('common.delete'), icon: 'pi pi-trash', styleClass: 'row-menu-danger', command: () => this.remove.emit(sheet) },
    ];
  }
}
