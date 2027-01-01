import { ChangeDetectionStrategy, Component } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Button } from '@openng/optimus-ui/button';
import { Checkbox } from '@openng/optimus-ui/checkbox';
import { Paginator } from '@openng/optimus-ui/paginator';
import { Tag } from '@openng/optimus-ui/tag';
import { Tooltip } from '@openng/optimus-ui/tooltip';

import { LocalDatePipe } from '../../../../shared/pipes/format.pipes';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { SheetListView } from '../sheet-list-view';

/** The sheet list as a grid of cards, paged on the server. */
@Component({
  selector: 'app-sheet-cards',
  imports: [Button, Checkbox, FormsModule, Paginator, Tag, Tooltip, LocalDatePipe, TranslatePipe],
  templateUrl: './sheet-cards.html',
  styleUrl: './sheet-cards.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SheetCards extends SheetListView {}
