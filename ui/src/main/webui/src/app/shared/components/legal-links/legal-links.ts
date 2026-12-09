import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { BrandingService } from '../../../core/branding.service';
import { TranslatePipe } from '../../pipes/translate.pipe';

/**
 * Links to the band's privacy policy and imprint (server config `sam.branding.privacy-url` /
 * `imprint-url`), at the foot of the app and of the public share page. Renders nothing when
 * neither is configured. They open in a new tab, so a musician doesn't lose their place.
 */
@Component({
  selector: 'app-legal-links',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (branding.hasLegalLinks()) {
      <nav class="legal-links" [attr.aria-label]="'legal.title' | translate">
        @if (branding.privacyUrl(); as url) {
          <a [href]="url" target="_blank" rel="noopener noreferrer" data-testid="link-privacy">{{
            'legal.privacy' | translate
          }}</a>
        }
        @if (branding.imprintUrl(); as url) {
          <a [href]="url" target="_blank" rel="noopener noreferrer" data-testid="link-imprint">{{
            'legal.imprint' | translate
          }}</a>
        }
      </nav>
    }
  `,
  styles: `
    .legal-links {
      display: flex;
      justify-content: center;
      flex-wrap: wrap;
      gap: 0.25rem 1.25rem;
      font-size: 0.75rem;
      line-height: 1rem;
    }

    a {
      color: var(--sam-text-muted);
      text-decoration: none;
    }

    a:hover,
    a:focus-visible {
      color: var(--sam-text);
      text-decoration: underline;
    }
  `,
})
export class LegalLinks {
  protected readonly branding = inject(BrandingService);
}
