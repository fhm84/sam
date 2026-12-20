import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

/** A–Z buttons: narrows the list to titles starting with a letter. Letters no title starts with are disabled. */
@Component({
  selector: 'app-letter-filter',
  templateUrl: './letter-filter.html',
  styleUrl: './letter-filter.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LetterFilter {
  readonly available = input<string[]>([]);
  readonly selected = input<string | null>(null);
  /** A letter was clicked; clicking the selected one again is for the page to read as "off". */
  readonly letterSelect = output<string>();

  protected readonly letters = LETTERS;
}
