import { TestBed } from '@angular/core/testing';
import { Observable, of, throwError } from 'rxjs';

import { Configuration } from './configuration';
import { TranslationService } from '../../core/translation.service';
import { AdminAccessApiService, AdminAntivirusApiService, AdminStorageApiService } from '../../core/api';
import { AccessStatus, AntivirusStatus, StorageIntegrityReport } from '../../model/datamodels';

function report(overrides: Partial<StorageIntegrityReport> = {}): StorageIntegrityReport {
  return {
    checkedDocuments: 2,
    storedFiles: 2,
    mismatches: [],
    missingFiles: [],
    orphanedFiles: [],
    leftoverTempFiles: [],
    ...overrides,
  };
}

describe('Configuration', () => {
  let component: Configuration;
  let api: { checkIntegrity: ReturnType<typeof vi.fn> };
  let accessApi: { status: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    api = { checkIntegrity: vi.fn().mockReturnValue(of(report())) };
    accessApi = { status: vi.fn().mockReturnValue(of({ releasedOnly: true })) };

    await TestBed.overrideComponent(Configuration, { set: { imports: [], template: '<div></div>' } })
      .configureTestingModule({
        imports: [Configuration],
        providers: [
          { provide: AdminStorageApiService, useValue: api },
          { provide: AdminAccessApiService, useValue: accessApi },
          { provide: AdminAntivirusApiService, useValue: { status: () => of({ enabled: false }), storedFiles: () => of({ state: 'NONE' }) } },
        ],
      })
      .compileComponents();

    component = TestBed.createComponent(Configuration).componentInstance;
  });

  it('shows a clean report', () => {
    (component as any).runCheck();

    expect((component as any).clean()).toBe(true);
    expect((component as any).running()).toBe(false);
  });

  it('lists damaged and missing documents together', () => {
    api.checkIntegrity.mockReturnValue(
      of(
        report({
          mismatches: [{ filename: 'a.pdf' }],
          missingFiles: [{ filename: 'b.pdf' }],
        }),
      ),
    );

    (component as any).runCheck();

    expect((component as any).clean()).toBe(false);
    expect((component as any).brokenDocuments().map((i: any) => i.filename)).toEqual(['a.pdf', 'b.pdf']);
  });

  it('is not clean with orphans only', () => {
    api.checkIntegrity.mockReturnValue(of(report({ orphanedFiles: ['zz/zz/x'] })));

    (component as any).runCheck();

    expect((component as any).clean()).toBe(false);
  });

  it('reports a failed check', () => {
    api.checkIntegrity.mockReturnValue(throwError(() => new Error('500')));

    (component as any).runCheck();

    expect((component as any).failed()).toBe(true);
    expect((component as any).running()).toBe(false);
    expect((component as any).report()).toBeNull();
  });
});

describe('Configuration, access to the music', () => {
  async function render(status: Observable<AccessStatus>): Promise<string> {
    await TestBed.configureTestingModule({
      imports: [Configuration],
      providers: [
        { provide: AdminStorageApiService, useValue: { checkIntegrity: vi.fn() } },
        { provide: AdminAccessApiService, useValue: { status: () => status } },
        { provide: AdminAntivirusApiService, useValue: { status: () => of({ enabled: false }), storedFiles: () => of({ state: 'NONE' }) } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(Configuration);
    fixture.detectChanges();
    return fixture.nativeElement.textContent;
  }

  it('says that reading is restricted', async () => {
    const text = await render(of({ releasedOnly: true }));

    expect(text).toContain('configuration.access.onDescription');
    expect(text).not.toContain('configuration.access.off');
  });

  it('warns while every login reads everything', async () => {
    const text = await render(of({ releasedOnly: false }));

    expect(text).toContain('configuration.access.offDescription');
    expect(text).not.toContain('configuration.access.on');
  });

  it('claims neither when the status is unknown', async () => {
    const text = await render(throwError(() => new Error('500')));

    expect(text).toContain('configuration.access.failed');
    expect(text).not.toContain('configuration.access.on');
    expect(text).not.toContain('configuration.access.off');
  });
});

describe('Configuration, virus scan', () => {
  async function render(status: Observable<AntivirusStatus>): Promise<string> {
    await TestBed.configureTestingModule({
      imports: [Configuration],
      providers: [
        { provide: AdminStorageApiService, useValue: { checkIntegrity: vi.fn() } },
        { provide: AdminAccessApiService, useValue: { status: () => of({ releasedOnly: true }) } },
        { provide: AdminAntivirusApiService, useValue: { status: () => status, storedFiles: () => of({ state: 'NONE' }) } },
      ],
    }).compileComponents();
    TestBed.inject(TranslationService).locale.set('de');
    const fixture = TestBed.createComponent(Configuration);
    fixture.detectChanges();
    return fixture.nativeElement.textContent;
  }

  const running: AntivirusStatus = {
    enabled: true,
    reachable: true,
    version: 'ClamAV 1.5.5',
    signaturesFrom: new Date('2026-12-28T06:25:39Z'),
    signaturesOutdated: false,
  };

  it.each<[string, AntivirusStatus]>([
    ['off', { enabled: false, reachable: false }],
    ['unreachable', { enabled: true, reachable: false }],
    ['outdated', { ...running, signaturesOutdated: true }],
    ['ok', running],
  ])('says when it is %s', async (state, status) => {
    const text = await render(of(status));

    const described = ['off', 'unreachable', 'outdated', 'ok'].filter((s) => text.includes(`configuration.antivirus.${s}Description`));
    expect(described).toEqual([state]);
  });

  it('offers the scan of the stored files only where there is a scanner', async () => {
    expect(await render(of(running))).toContain('configuration.storedFiles.title');
    TestBed.resetTestingModule();
    expect(await render(of({ enabled: false }))).not.toContain('configuration.storedFiles.title');
  });

  it('shows how old the signatures are', async () => {
    const text = await render(of(running));

    expect(text).toContain('ClamAV 1.5.5');
    expect(text).toContain('28.12.2026');
  });

  it('claims nothing when the state is unknown', async () => {
    const text = await render(throwError(() => new Error('500')));

    expect(text).toContain('configuration.antivirus.failed');
    expect(text).not.toContain('configuration.antivirus.ok');
    expect(text).not.toContain('configuration.antivirus.off');
  });
});
