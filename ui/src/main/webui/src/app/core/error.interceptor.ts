import { HttpContextToken, HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { MessageService } from '@openng/optimus-ui/api';
import { LoginExpiryService } from './auth/login-expiry.service';
import { PUBLIC_API } from './auth/public-api-auth.interceptor';
import { TranslationService } from './translation.service';
import { ErrorResponse } from '../model/datamodels';

/** Set on a request whose errors the caller shows itself (e.g. an expected 404), so no toast appears. */
export const SKIP_ERROR_TOAST = new HttpContextToken<boolean>(() => false);

/** Set on a request where a 409 has one meaning: the translation key of the toast's headline for it. */
export const CONFLICT_SUMMARY = new HttpContextToken<string | null>(() => null);

/**
 * The server's own explanation of a refused request (400 validation, 409 conflict such as "still
 * credited on 2 sheets"), from its `ErrorResponse` body. Other errors have no message meant for users.
 */
export function serverMessage(error: HttpErrorResponse): string | undefined {
  if (error.status !== 400 && error.status !== 409) return undefined;
  const message: unknown = (error.error as ErrorResponse | null)?.message;
  return typeof message === 'string' && message.trim() ? message : undefined;
}

/**
 * Why a request was refused, for the user: in the app's own words where the server names the case (a
 * file too large, the virus scan), otherwise the server's message.
 */
export function refusalReason(error: HttpErrorResponse, t: TranslationService): string | undefined {
  // From the web server, before our API sees the file: without a message
  if (error.status === 413) return t.t('errors.fileTooLarge');
  const { code, subject } = refusal(error);
  return code ? t.t(`errors.codes.${code}`, { subject: subject ?? '' }) : serverMessage(error);
}

function refusal(error: HttpErrorResponse): ErrorResponse {
  // Text or a Blob for some requests, null without a body
  return typeof error.error === 'object' && error.error ? (error.error as ErrorResponse) : {};
}

/**
 * Our API refused the login itself. Public (share link) requests carry none, and the OIDC
 * library's own requests go to the provider.
 */
function loginRefused(url: string, error: HttpErrorResponse): boolean {
  return error.status === 401 && url.startsWith('/api/') && !url.startsWith(PUBLIC_API);
}

export const errorInterceptor: HttpInterceptorFn = (req, next) => {
  const messageService = inject(MessageService);
  const t = inject(TranslationService);
  const loginExpiry = inject(LoginExpiryService);

  return next(req).pipe(
    catchError((error: HttpErrorResponse) => {
      // Before SKIP_ERROR_TOAST: no page explains this one, and after a reload the first
      // requests to fail are ones without a toast (/api/me/access)
      if (loginRefused(req.url, error)) {
        loginExpiry.report();
        return throwError(() => error);
      }
      if (req.context.get(SKIP_ERROR_TOAST)) {
        return throwError(() => error);
      }
      const conflict = error.status === 409 ? req.context.get(CONFLICT_SUMMARY) : null;
      messageService.add({
        severity: 'error',
        summary: t.t(conflict ?? 'errors.requestFailed'),
        detail: refusalReason(error, t),
        life: 5000,
        // A virus is worth more than five seconds
        sticky: refusal(error).code === 'INFECTED_FILE',
      });
      return throwError(() => error);
    }),
  );
};
