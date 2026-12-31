import { Pipe, PipeTransform, inject } from '@angular/core';
import { TranslationService } from '../../core/translation.service';
import { formatDate, formatDateTime } from '../utils/date.utils';
import { formatSize } from '../utils/format.utils';

// Impure like the translate pipe: a switch of the language changes the text, not the value.

/** The day of a `LocalDate` or a point in time, in the chosen language's format. */
@Pipe({ name: 'localDate', pure: false })
export class LocalDatePipe implements PipeTransform {
  private readonly i18n = inject(TranslationService);

  transform(value: Date | string | null | undefined): string {
    return formatDate(value, this.i18n.formatLocale());
  }
}

/** A point in time with its time of day, in the chosen language's format. */
@Pipe({ name: 'localDateTime', pure: false })
export class LocalDateTimePipe implements PipeTransform {
  private readonly i18n = inject(TranslationService);

  transform(value: Date | string | null | undefined): string {
    return formatDateTime(value, this.i18n.formatLocale());
  }
}

/** A file's size, in the chosen language's format. */
@Pipe({ name: 'fileSize', pure: false })
export class FileSizePipe implements PipeTransform {
  private readonly i18n = inject(TranslationService);

  transform(bytes: number | null | undefined): string {
    return formatSize(bytes, this.i18n.formatLocale());
  }
}
