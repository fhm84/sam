import { Pipe, PipeTransform, inject } from '@angular/core';
import { TranslationParams, TranslationService } from '../../core/translation.service';

@Pipe({
  name: 'translate',
  pure: false,
})
export class TranslatePipe implements PipeTransform {
  private readonly i18n = inject(TranslationService);

  transform(key: string, params?: TranslationParams): string {
    return this.i18n.t(key, params);
  }
}
