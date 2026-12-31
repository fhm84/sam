import { Injectable, inject, signal, computed } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Optimus } from '@openng/optimus-ui/config';
import { firstValueFrom } from 'rxjs';

export type Locale = 'en' | 'de';

/** The region whose formats a language gets; plain `en` would be the American ones. */
export type FormatLocale = 'en-GB' | 'de-DE';

const FORMAT_LOCALES: Record<Locale, FormatLocale> = { en: 'en-GB', de: 'de-DE' };

/** Values for a text's `{name}` placeholders. */
export type TranslationParams = Record<string, string | number>;

const STORAGE_KEY = 'sam-locale';
const SUPPORTED_LOCALES: Locale[] = ['en', 'de'];

/** The language the user chose, else the browser's if SAM has it, else English. */
export function detectLocale(): Locale {
  const stored = localStorage.getItem(STORAGE_KEY) as Locale | null;
  if (stored && SUPPORTED_LOCALES.includes(stored)) return stored;
  const browserLang = navigator.language.split('-')[0] as Locale;
  return SUPPORTED_LOCALES.includes(browserLang) ? browserLang : 'en';
}

@Injectable({ providedIn: 'root' })
export class TranslationService {
  private readonly http = inject(HttpClient);
  private readonly optimus = inject(Optimus);

  readonly locale = signal<Locale>(detectLocale());
  /** For everything that formats a date or a number: the chosen language's, not the browser's. */
  readonly formatLocale = computed(() => FORMAT_LOCALES[this.locale()]);
  private readonly translations = signal<Record<string, unknown>>({});

  /** Version counter that bumps on every locale load to invalidate pipes */
  readonly version = signal(0);

  readonly localeLabel = computed(() => (this.locale() === 'en' ? 'DE' : 'EN'));

  /**
   * Look up a dotted key path (e.g. "nav.sheets") in the loaded translations.
   * Falls back to the key itself if not found. `params` fill the text's `{name}` placeholders,
   * each one everywhere it occurs; one without a value stays as it is.
   */
  t(key: string, params?: TranslationParams): string {
    // Touch version so computed/pipe consumers re-evaluate
    this.version();
    const parts = key.split('.');
    let current: unknown = this.translations();
    for (const part of parts) {
      if (current && typeof current === 'object' && part in current) {
        current = (current as Record<string, unknown>)[part];
      } else {
        return key;
      }
    }
    if (typeof current !== 'string') return key;
    if (!params) return current;
    // One pass with a function: a value may itself contain `{…}` or `$&`, and shows as it is
    return current.replace(/\{(\w+)\}/g, (placeholder, name: string) =>
      Object.hasOwn(params, name) ? String(params[name]) : placeholder,
    );
  }

  /**
   * Switch to a new locale. Loads the JSON, updates Optimus UI, persists preference.
   */
  async setLocale(locale: Locale): Promise<void> {
    const data = await firstValueFrom(this.http.get<Record<string, unknown>>(`/i18n/${locale}.json`));
    this.translations.set(data);
    this.locale.set(locale);
    this.version.update((v) => v + 1);
    localStorage.setItem(STORAGE_KEY, locale);
    document.documentElement.lang = locale;

    if (data['optimus'] && typeof data['optimus'] === 'object') {
      this.optimus.setTranslation(data['optimus'] as Record<string, unknown>);
    }
  }

  /**
   * Toggle between EN and DE.
   */
  async toggleLocale(): Promise<void> {
    const next: Locale = this.locale() === 'en' ? 'de' : 'en';
    await this.setLocale(next);
  }

  /**
   * Load the initial locale. Called via APP_INITIALIZER.
   */
  initialize(): Promise<void> {
    return this.setLocale(this.locale());
  }
}
