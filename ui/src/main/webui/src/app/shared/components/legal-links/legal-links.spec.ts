import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BrandingService } from '../../../core/branding.service';
import { TranslationService } from '../../../core/translation.service';
import { LegalLinks } from './legal-links';

describe('LegalLinks', () => {
  const privacyUrl = signal<string | null>(null);
  const imprintUrl = signal<string | null>(null);

  function render(): HTMLElement {
    TestBed.configureTestingModule({
      imports: [LegalLinks],
      providers: [
        {
          provide: BrandingService,
          useValue: {
            privacyUrl,
            imprintUrl,
            hasLegalLinks: () => !!privacyUrl() || !!imprintUrl(),
          },
        },
        { provide: TranslationService, useValue: { t: (key: string) => key, version: signal(0) } },
      ],
    });
    const fixture = TestBed.createComponent(LegalLinks);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  beforeEach(() => {
    privacyUrl.set(null);
    imprintUrl.set(null);
  });

  it('renders nothing without configured links', () => {
    expect(render().querySelector('nav')).toBeNull();
  });

  it('links both pages in a new tab without handing over the opener', () => {
    privacyUrl.set('https://band.example/datenschutz');
    imprintUrl.set('https://band.example/impressum');

    const el = render();
    const privacy = el.querySelector<HTMLAnchorElement>('[data-testid="link-privacy"]')!;
    const imprint = el.querySelector<HTMLAnchorElement>('[data-testid="link-imprint"]')!;

    expect(privacy.href).toBe('https://band.example/datenschutz');
    expect(privacy.textContent?.trim()).toBe('legal.privacy');
    expect(privacy.target).toBe('_blank');
    expect(privacy.rel).toBe('noopener noreferrer');
    expect(imprint.href).toBe('https://band.example/impressum');
  });

  it('shows only the link that is configured', () => {
    imprintUrl.set('https://band.example/impressum');

    const el = render();
    expect(el.querySelector('[data-testid="link-privacy"]')).toBeNull();
    expect(el.querySelector('[data-testid="link-imprint"]')).not.toBeNull();
  });
});
