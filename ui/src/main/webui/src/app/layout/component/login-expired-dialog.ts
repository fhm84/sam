import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Button } from '@openng/optimus-ui/button';
import { Dialog } from '@openng/optimus-ui/dialog';
import { AuthService } from '../../core/auth/auth.service';
import { LoginExpiryService } from '../../core/auth/login-expiry.service';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';

/**
 * Says that the login has expired and offers a new one. Doesn't redirect by itself: that would
 * throw away what the user was typing.
 */
@Component({
  selector: 'app-login-expired-dialog',
  imports: [Button, Dialog, TranslatePipe],
  templateUrl: './login-expired-dialog.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoginExpiredDialog {
  protected readonly expiry = inject(LoginExpiryService);
  private readonly auth = inject(AuthService);

  protected onVisibleChange(visible: boolean): void {
    if (!visible) this.expiry.dismiss();
  }

  protected signIn(): void {
    this.auth.loginAgain();
  }
}
