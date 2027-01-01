import { HttpHeaders, HttpResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { of, throwError } from 'rxjs';
import { MessageService } from '@openng/optimus-ui/api';
import { CollectionsApiService, EnsemblesApiService } from '../../../core/api';
import { TranslationService } from '../../../core/translation.service';
import { GemaSetlistsDialog } from './gema-setlists-dialog';

describe('GemaSetlistsDialog', () => {
  let fixture: ComponentFixture<GemaSetlistsDialog>;
  let dialog: any;
  let add: ReturnType<typeof vi.spyOn>;
  let click: ReturnType<typeof vi.spyOn>;
  const api = { downloadGemaSetlists: vi.fn() };
  const zip = new HttpResponse({
    body: new Blob(['zip']),
    headers: new HttpHeaders({ 'Content-Disposition': "attachment; filename*=utf-8''lists.zip" }),
  });

  function open(): void {
    fixture.componentRef.setInput('visible', true);
    fixture.detectChanges();
  }

  beforeEach(() => {
    vi.useFakeTimers({ now: new Date(2027, 5, 14, 12), toFake: ['Date'] });
    URL.createObjectURL = vi.fn().mockReturnValue('blob:x');
    URL.revokeObjectURL = vi.fn();
    click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    api.downloadGemaSetlists.mockReset().mockReturnValue(of(zip));
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        MessageService,
        { provide: CollectionsApiService, useValue: api },
        { provide: EnsemblesApiService, useValue: { find: () => of({ data: [{ id: 'e1', name: 'Band' }] }) } },
        { provide: TranslationService, useValue: { t: (k: string) => k, version: () => 0 } },
      ],
    });
    add = vi.spyOn(TestBed.inject(MessageService), 'add');
    fixture = TestBed.createComponent(GemaSetlistsDialog);
    dialog = fixture.componentInstance;
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('starts with this year so far, and downloads its lists', () => {
    open();
    dialog.download();
    expect(api.downloadGemaSetlists).toHaveBeenCalledWith('2027-01-01', '2027-06-14', undefined);
    expect(click).toHaveBeenCalledOnce();
    expect(dialog.visible()).toBe(false);
  });

  it('starts with last year in January', () => {
    vi.setSystemTime(new Date(2027, 0, 2));
    open();
    dialog.form.patchValue({ ensembleId: 'e1' });
    dialog.download();
    expect(api.downloadGemaSetlists).toHaveBeenCalledWith('2026-01-01', '2026-12-31', 'e1');
  });

  it('needs both days, in their order; one day is a period', () => {
    open();
    dialog.form.patchValue({ from: new Date(2027, 5, 15) });
    expect(dialog.form.hasError('period')).toBe(true);
    dialog.form.patchValue({ to: null });
    dialog.download();
    expect(api.downloadGemaSetlists).not.toHaveBeenCalled();

    dialog.form.patchValue({ from: new Date(2027, 5, 13, 18), to: new Date(2027, 5, 13) });
    expect(dialog.form.valid).toBe(true);
  });

  it('says so and stays open when there was no concert', () => {
    api.downloadGemaSetlists.mockReturnValue(of(new HttpResponse({ status: 204 })));
    open();
    dialog.download();
    expect(add).toHaveBeenCalledWith({ severity: 'info', summary: 'collections.gema.none' });
    expect(click).not.toHaveBeenCalled();
    expect(dialog.visible()).toBe(true);
  });

  it('stays open after an error', () => {
    api.downloadGemaSetlists.mockReturnValue(throwError(() => new Error('500')));
    open();
    dialog.download();
    expect(add).toHaveBeenCalledWith({ severity: 'error', summary: 'collections.gema.error' });
    expect(dialog.visible()).toBe(true);
    expect(dialog.loading()).toBe(false);
  });
});
