import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { AuthService } from '../../core/auth/auth.service';
import { LoginExpiryService } from '../../core/auth/login-expiry.service';
import { TranslationService } from '../../core/translation.service';
import { LoginExpiredDialog } from './login-expired-dialog';

describe('LoginExpiredDialog', () => {
  const loginAgain = vi.fn();

  async function create(): Promise<LoginExpiryService> {
    TestBed.configureTestingModule({
      imports: [LoginExpiredDialog],
      providers: [
        { provide: AuthService, useValue: { loginAgain } },
        { provide: TranslationService, useValue: { t: (key: string) => key } },
      ],
    });
    const fixture = TestBed.createComponent(LoginExpiredDialog);
    fixture.autoDetectChanges();
    const expiry = TestBed.inject(LoginExpiryService);
    expect(button('errors.loginExpired.signIn')).toBeUndefined();
    expiry.report();
    await fixture.whenStable();
    return expiry;
  }

  const button = (label: string) =>
    [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === label);

  it('offers a new login once the server has refused the old one', async () => {
    await create();

    button('errors.loginExpired.signIn')!.click();

    expect(loginAgain).toHaveBeenCalledOnce();
  });

  it('can be closed, and comes back with the next refused request', async () => {
    const expiry = await create();

    button('common.close')!.click();
    expect(expiry.expired()).toBe(false);

    expiry.report();
    expect(expiry.expired()).toBe(true);
  });
});
