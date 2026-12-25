import { Directive, Injectable } from '@angular/core';
import { FilterService } from '@openng/optimus-ui/api';
import { bestMatches } from '../utils/best-match.utils';

type Option = Record<string, string | string[] | undefined>;

/** The selects' filter with {@link bestMatches}: the fields of `filterBy` may hold texts or lists of them. */
@Injectable()
class BestMatchFilter extends FilterService {
  override filter(value: Option[] | null, fields: string[], filterValue: string): Option[] {
    return bestMatches(value ?? [], filterValue, (option) => fields.flatMap((field) => option[field]));
  }
}

/**
 * Lists what fits the typed text best first ("horn" → "Horn (F)" before "Alt-Horn (F)"); without it
 * the filter keeps the options' order. Until something is typed, the options stay as they are.
 *
 * `<p-select appBestMatchFirst [filter]="true" filterBy="label,aliases" …>`, also for `p-multiselect`.
 */
@Directive({
  selector: 'p-select[appBestMatchFirst], p-multiselect[appBestMatchFirst]',
  providers: [{ provide: FilterService, useClass: BestMatchFilter }],
})
export class BestMatchFirst {}
