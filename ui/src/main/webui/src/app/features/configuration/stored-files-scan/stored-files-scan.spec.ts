import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { AdminAntivirusApiService } from '../../../core/api';
import { TranslationService } from '../../../core/translation.service';
import { StoredFilesScan } from '../../../model/datamodels';
import { StoredFilesScanPanel } from './stored-files-scan';

describe('StoredFilesScanPanel', () => {
  const api = {
    storedFiles: vi.fn<() => Observable<StoredFilesScan>>(),
    scanStoredFiles: vi.fn<() => Observable<StoredFilesScan>>(),
  };
  let fixture: ComponentFixture<StoredFilesScanPanel>;

  const finished: StoredFilesScan = {
    state: 'FINISHED',
    files: 3,
    scanned: 3,
    finishedAt: new Date(2026, 11, 31, 13, 57),
    infected: [],
    unscanned: [],
  };
  const running = (scanned: number): StoredFilesScan => ({ state: 'RUNNING', files: 4, scanned, infected: [], unscanned: [] });

  function render(scan: Observable<StoredFilesScan>, scannerReady = true): void {
    api.storedFiles.mockReturnValue(scan);
    TestBed.configureTestingModule({
      imports: [StoredFilesScanPanel],
      providers: [provideRouter([]), { provide: AdminAntivirusApiService, useValue: api }],
    });
    TestBed.inject(TranslationService).locale.set('de');
    fixture = TestBed.createComponent(StoredFilesScanPanel);
    fixture.componentRef.setInput('scannerReady', scannerReady);
    fixture.detectChanges();
  }

  const text = () => fixture.nativeElement.textContent as string;
  const button = () => fixture.nativeElement.querySelector('[data-testid="btn-scan-stored-files"] button') as HTMLButtonElement;
  const results = () => ['infected', 'clean', 'incomplete', 'stopped'].filter((r) => text().includes(`configuration.storedFiles.result.${r}`));

  function wait(): void {
    vi.advanceTimersByTime(2000);
    fixture.detectChanges();
  }

  beforeEach(() => {
    vi.useFakeTimers();
    vi.resetAllMocks();
  });
  afterEach(() => vi.useRealTimers());

  it('claims nothing before the first scan', () => {
    render(of({ state: 'NONE', files: 0, scanned: 0, infected: [], unscanned: [] }));

    expect(results()).toEqual([]);
    expect(button().disabled).toBe(false);
  });

  it('starts a scan and follows it to its end', () => {
    render(of({ state: 'NONE' }));
    api.scanStoredFiles.mockReturnValue(of(running(0)));
    api.storedFiles.mockReturnValue(of(running(2)));

    button().click();
    fixture.detectChanges();
    expect(text()).toContain('configuration.storedFiles.progress');
    expect(button().disabled).toBe(true);
    expect(results()).toEqual([]);

    wait();
    expect(fixture.nativeElement.querySelector('[role="progressbar"]').getAttribute('aria-valuenow')).toBe('50');

    api.storedFiles.mockReturnValue(of(finished));
    wait();
    expect(results()).toEqual(['clean']);
    expect(text()).toContain('31.12.2026, 13:57');
    expect(button().disabled).toBe(false);

    const calls = api.storedFiles.mock.calls.length;
    wait();
    expect(api.storedFiles).toHaveBeenCalledTimes(calls);
  });

  it('shows a scan that already runs, and keeps asking when an answer fails', () => {
    render(of(running(1)));
    api.storedFiles.mockReturnValue(throwError(() => new Error('502')));
    wait();
    expect(text()).toContain('configuration.storedFiles.failed');

    api.storedFiles.mockReturnValue(of(finished));
    wait();
    expect(text()).not.toContain('configuration.storedFiles.failed');
    expect(results()).toEqual(['clean']);
  });

  it('stops asking when the page is left', () => {
    render(of(running(1)));
    fixture.destroy();
    vi.advanceTimersByTime(10_000);

    expect(api.storedFiles).toHaveBeenCalledTimes(1);
  });

  it('names infected files and links to where they are used', () => {
    render(
      of({
        ...finished,
        infected: [
          {
            documentId: 'd1',
            filename: 'scan.pdf',
            signature: 'Eicar-Test-Signature',
            uses: [
              { sheetId: 's1', title: 'Polka', part: 'Horn 2' },
              { collectionId: 'c1', title: 'Concert' },
            ],
          },
          { documentId: 'd2', filename: 'new.pdf', signature: 'Eicar-Test-Signature', uses: [] },
        ],
      }),
    );

    expect(results()).toEqual(['infected']);
    expect(text()).toContain('scan.pdf');
    const links = [...fixture.nativeElement.querySelectorAll('tbody a')].map((a) => [a.textContent.trim(), a.getAttribute('href')]);
    expect(links).toEqual([
      ['Polka – Horn 2', '/sheets/s1'],
      ['Concert', '/collections/c1'],
      ['configuration.storedFiles.unassigned', '/uploads'],
    ]);
  });

  it('never calls a scan clean that has files without a result, or was cut short', () => {
    const unscanned: StoredFilesScan['unscanned'] = [{ documentId: 'd1', filename: 'big.zip', reason: 'SCAN_INCOMPLETE' }];
    render(of({ ...finished, unscanned }));
    expect(results()).toEqual(['incomplete']);
    expect(text()).toContain('configuration.storedFiles.reasons.SCAN_INCOMPLETE');

    TestBed.resetTestingModule();
    render(of({ ...finished, state: 'STOPPED', scanned: 1 }));
    expect(results()).toEqual(['stopped']);
    expect(text()).toContain('configuration.storedFiles.stoppedHint');
  });

  it('offers no scan while the scanner doesn’t answer', () => {
    render(of(finished), false);

    expect(button().disabled).toBe(true);
  });
});
