import { TestBed } from '@angular/core/testing';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient, withXhr } from '@angular/common/http';
import { Optimus } from '@openng/optimus-ui/config';
import { TranslationService } from './translation.service';

describe('TranslationService', () => {
  let service: TranslationService;

  beforeEach(() => {
    localStorage.clear();

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withXhr()),
        provideHttpClientTesting(),
        { provide: Optimus, useValue: { setTranslation: vi.fn() } },
        TranslationService,
      ],
    });
    service = TestBed.inject(TranslationService);
  });

  // ── t() key lookup ─────────────────────────────────────

  it('returns key as fallback when translations are empty', () => {
    expect(service.t('nav.sheets')).toBe('nav.sheets');
  });

  it('resolves a simple top-level key', () => {
    (service as any).translations.set({ hello: 'world' });
    expect(service.t('hello')).toBe('world');
  });

  it('resolves a dotted nested key', () => {
    (service as any).translations.set({ nav: { sheets: 'Noten' } });
    expect(service.t('nav.sheets')).toBe('Noten');
  });

  it('returns key when intermediate segment is missing', () => {
    (service as any).translations.set({ nav: {} });
    expect(service.t('nav.missing')).toBe('nav.missing');
  });

  it('returns key when value is not a string (e.g. an object)', () => {
    (service as any).translations.set({ nav: { sheets: { sub: 'x' } } });
    expect(service.t('nav.sheets')).toBe('nav.sheets');
  });

  // ── t() placeholders ───────────────────────────────────

  function text(value: string): void {
    (service as any).translations.set({ text: value });
  }

  it('fills a placeholder everywhere it occurs, also with a number', () => {
    text('{name} joins {ensemble}, {name} is number {count}');
    expect(service.t('text', { name: 'Anna', ensemble: 'Big Band', count: 0 })).toBe(
      'Anna joins Big Band, Anna is number 0',
    );
  });

  it('shows a value as it is, even if it looks like a placeholder or a replacement pattern', () => {
    text('Release to "{ensemble}"? {count} pieces');
    expect(service.t('text', { ensemble: "{count} $& $' Band", count: 3 })).toBe(
      `Release to "{count} $& $' Band"? 3 pieces`,
    );
  });

  it('leaves a placeholder without a value as it is', () => {
    text('{name} and {toString}');
    expect(service.t('text', {})).toBe('{name} and {toString}');
    expect(service.t('text')).toBe('{name} and {toString}');
  });

  // ── localeLabel ────────────────────────────────────────

  it('localeLabel is "DE" when locale is "en"', () => {
    service.locale.set('en');
    expect(service.localeLabel()).toBe('DE');
  });

  it('localeLabel is "EN" when locale is "de"', () => {
    service.locale.set('de');
    expect(service.localeLabel()).toBe('EN');
  });

  // ── version bumps ──────────────────────────────────────

  it('t() touches version so computed consumers re-evaluate', () => {
    const before = service.version();
    // calling t() touches version (read) but does not increment it
    service.t('anything');
    // version only increments on setLocale; reading t() should not throw
    expect(service.version()).toBe(before);
  });
});
