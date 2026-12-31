import { TestBed } from '@angular/core/testing';
import { Observable, of, throwError } from 'rxjs';

import { Configuration } from './configuration';
import { AdminAccessApiService, AdminStorageApiService } from '../../core/api';
import { AccessStatus, StorageIntegrityReport } from '../../model/datamodels';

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
