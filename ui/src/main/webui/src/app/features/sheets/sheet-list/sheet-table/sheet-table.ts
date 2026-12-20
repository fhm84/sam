import { ChangeDetectionStrategy, Component } from '@angular/core';
import { MenuItem } from '@openng/optimus-ui/api';
import { Button } from '@openng/optimus-ui/button';
import { TableModule } from '@openng/optimus-ui/table';
import { Tooltip } from '@openng/optimus-ui/tooltip';

import { RowActions } from '../../../../shared/components/row-actions/row-actions';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { SheetMusicSearchResult } from '../../../../model/datamodels';
import { SheetListView } from '../sheet-list-view';

/** The sheet list as a table, one row per sheet, paged on the server. */
@Component({
  selector: 'app-sheet-table',
  imports: [TableModule, Button, Tooltip, RowActions, TranslatePipe],
  templateUrl: './sheet-table.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SheetTable extends SheetListView {
  protected rowMenuItems(sheet: SheetMusicSearchResult): MenuItem[] {
    return [
      { label: this.t.t('common.addToCollection'), icon: 'pi pi-folder-plus', command: () => this.addToCollection.emit(sheet) },
      { label: this.t.t('sheets.edit'), icon: 'pi pi-pencil', command: () => this.edit.emit(sheet) },
      { label: this.t.t('common.delete'), icon: 'pi pi-trash', styleClass: 'row-menu-danger', command: () => this.remove.emit(sheet) },
    ];
  }
}
