import { HttpClient, HttpContext, HttpErrorResponse, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MessageService } from '@openng/optimus-ui/api';
import { vi } from 'vitest';
import { LoginExpiryService } from './auth/login-expiry.service';
import { CONFLICT_SUMMARY, SKIP_ERROR_TOAST, errorInterceptor, refusalReason, serverMessage } from './error.interceptor';
import { TranslationService } from './translation.service';

describe('errorInterceptor', () => {
  let toast: ReturnType<typeof vi.fn>;

  function fail(url: string, status: number, context = new HttpContext(), body: object | null = null): LoginExpiryService {
    toast = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([errorInterceptor])),
        provideHttpClientTesting(),
        { provide: MessageService, useValue: { add: toast } },
        { provide: TranslationService, useValue: { t: (key: string) => key } },
      ],
    });
    const failed = vi.fn();
    TestBed.inject(HttpClient).get(url, { context }).subscribe({ error: failed });
    TestBed.inject(HttpTestingController).expectOne(url).flush(body, { status, statusText: 'Error' });
    expect(failed).toHaveBeenCalledOnce();
    return TestBed.inject(LoginExpiryService);
  }

  it('reports a refused login instead of showing a toast', () => {
    expect(fail('/api/sheets', 401).expired()).toBe(true);
    expect(toast).not.toHaveBeenCalled();
  });

  it('reports it for requests without a toast too (the first ones after a reload)', () => {
    const context = new HttpContext().set(SKIP_ERROR_TOAST, true);

    expect(fail('/api/me/access', 401, context).expired()).toBe(true);
  });

  it('leaves share links and the login provider alone', () => {
    expect(fail('/api/public/shares/abc', 401).expired()).toBe(false);
    TestBed.resetTestingModule();
    expect(fail('https://login.example/api/oidc/token', 401).expired()).toBe(false);
  });

  it('shows a toast for other errors', () => {
    expect(fail('/api/sheets', 403).expired()).toBe(false);
    expect(toast).toHaveBeenCalledOnce();
  });

  it('keeps a virus on the screen, other refusals for a moment', () => {
    fail('/api/x/attachment', 422, undefined, { code: 'INFECTED_FILE', subject: 'Eicar-Test-Signature' });
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ detail: 'errors.codes.INFECTED_FILE', sticky: true }));
    TestBed.resetTestingModule();
    fail('/api/x/attachment', 503, undefined, { code: 'SCAN_UNAVAILABLE' });
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ detail: 'errors.codes.SCAN_UNAVAILABLE', sticky: false }));
  });

  it('says what a conflict means where the request names it, but only for a conflict', () => {
    const context = () => new HttpContext().set(CONFLICT_SUMMARY, 'sheets.messages.duplicate');
    fail('/api/sheets', 409, context());
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ summary: 'sheets.messages.duplicate' }));
    TestBed.resetTestingModule();
    fail('/api/sheets', 500, context());
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ summary: 'errors.requestFailed' }));
  });
});

describe('refusalReason', () => {
  const t = { t: (key: string, params?: object) => (params ? `${key} ${JSON.stringify(params)}` : key) } as TranslationService;
  const reason = (status: number, error: unknown) => refusalReason(new HttpErrorResponse({ status, error }), t);

  it('uses the app’s own words where the server names the case', () => {
    expect(reason(422, { message: 'The virus scanner found …', code: 'INFECTED_FILE', subject: 'Eicar-Test-Signature' }))
      .toBe('errors.codes.INFECTED_FILE {"subject":"Eicar-Test-Signature"}');
    expect(reason(503, { message: 'Please try again later', code: 'SCAN_UNAVAILABLE' })).toContain('errors.codes.SCAN_UNAVAILABLE');
    expect(reason(413, null)).toBe('errors.fileTooLarge');
  });

  it('falls back to the server’s message, or nothing', () => {
    expect(reason(400, { message: 'Uploaded file is empty' })).toBe('Uploaded file is empty');
    expect(reason(503, null)).toBeUndefined();
    expect(reason(502, '<html>Bad gateway</html>')).toBeUndefined();
  });
});

describe('serverMessage', () => {
  const response = (status: number, error: unknown) => new HttpErrorResponse({ status, error });

  it('returns the message of a refused request', () => {
    expect(serverMessage(response(409, { status: 409, error: 'Conflict', message: 'Person is still credited' })))
      .toBe('Person is still credited');
    expect(serverMessage(response(400, { message: 'A person needs a name' }))).toBe('A person needs a name');
  });

  it('returns nothing for other errors or bodies without a message', () => {
    expect(serverMessage(response(500, { message: 'NullPointerException' }))).toBeUndefined();
    expect(serverMessage(response(409, null))).toBeUndefined();
    expect(serverMessage(response(409, { message: '  ' }))).toBeUndefined();
    expect(serverMessage(response(400, 'plain text'))).toBeUndefined();
  });
});
