import { HttpResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { of, Subject, throwError } from 'rxjs';

import { DocumentsApiService } from '../../../core/api/documents-api.service';
import { TranslationService } from '../../../core/translation.service';
import { Instrumentation } from '../../../model/datamodels';
import { PartDownload } from './part-download';

const part = (...files: string[]) =>
  ({
    id: 'p1',
    instrument: { id: 'HORN', name: 'Horn' },
    partLabel: '1.',
    attachments: files.map((name) => ({ id: name, displayName: name })),
  }) as Instrumentation;

describe('PartDownload', () => {
  let download: ReturnType<typeof vi.fn>;
  let fixture: ComponentFixture<PartDownload>;
  let saved: string[];

  beforeEach(() => {
    saved = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      saved.push(this.download);
    });
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} }));
    download = vi.fn(() => of(new HttpResponse({ body: new Blob(['x']) })));
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        {
          provide: DocumentsApiService,
          useValue: { download, forInstrumentations: (s: string, p: string) => `/${s}/${p}` },
        },
        {
          provide: TranslationService,
          useValue: { t: (k: string, p?: Record<string, unknown>) => [k, ...Object.values(p ?? {})].join(' ') },
        },
      ],
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    document.body.querySelectorAll('.p-menu').forEach((e) => e.remove());
  });

  function render(shown: Instrumentation, standIn = false): HTMLElement {
    fixture = TestBed.createComponent(PartDownload);
    fixture.componentRef.setInput('sheetId', 's1');
    fixture.componentRef.setInput('part', shown);
    fixture.componentRef.setInput('standIn', standIn);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }
  const button = () => (fixture.nativeElement as HTMLElement).querySelector('button');

  it("downloads a part's only file on a tap", () => {
    render(part('horn-1.pdf'));
    expect(button()!.textContent).toContain('Horn · 1.');
    expect(button()!.getAttribute('aria-label')).toBe('partDownload.download Horn · 1.');
    button()!.click();
    expect(download).toHaveBeenCalledExactlyOnceWith('/s1/p1', 'horn-1.pdf');
    expect(saved).toEqual(['horn-1.pdf']);
  });

  it('lists several files by name to choose from', async () => {
    render(part('b.mp3', 'a.pdf'));
    expect(button()!.getAttribute('aria-label')).toBe('partDownload.chooseFile Horn · 1. 2');
    button()!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(download).not.toHaveBeenCalled();
    const items = [...document.querySelectorAll<HTMLElement>('.p-menu-item')];
    expect(items.map((i) => i.textContent!.trim())).toEqual(['a.pdf', 'b.mp3']);
    items[1].querySelector<HTMLElement>('.p-menu-item-content')!.click();
    expect(download).toHaveBeenCalledExactlyOnceWith('/s1/p1', 'b.mp3');
  });

  it('asks for the preview of the file the browser can show, also with a choice, and downloads nothing', async () => {
    const eye = () => fixture.nativeElement.querySelector('[data-testid="btn-part-preview-p1"] button') as HTMLElement;
    const shown = part('horn.mp3', 'b.pdf');
    render(shown);
    expect(eye()).toBeNull();

    const asked: (string | undefined)[] = [];
    shown.attachments![1].mimeType = 'application/pdf';
    render(shown);
    fixture.componentInstance.preview.subscribe((doc) => asked.push(doc.filename));
    eye().click();
    expect(asked).toEqual(['b.pdf']);

    const several = part('horn.mp3', 'b.pdf', 'a.png');
    several.attachments![1].mimeType = 'application/pdf';
    several.attachments![2].mimeType = 'image/png';
    render(several);
    fixture.componentInstance.preview.subscribe((doc) => asked.push(doc.filename));
    eye().click();
    fixture.detectChanges();
    await fixture.whenStable();
    const items = [...document.querySelectorAll<HTMLElement>('.p-menu-item')];
    expect(items.map((i) => i.textContent!.trim())).toEqual(['a.png', 'b.pdf']);
    items[0].querySelector<HTMLElement>('.p-menu-item-content')!.click();
    expect(asked).toEqual(['b.pdf', 'a.png']);
    expect(download).not.toHaveBeenCalled();
  });

  it('shows a part without a file as such, and not as a button', () => {
    expect(render(part()).textContent!.trim()).toBe('partDownload.withoutFile Horn · 1.');
    expect(button()).toBeNull();
  });

  it('shows a stand-in part more weakly', () => {
    render(part('horn-1.pdf'));
    expect(button()!.classList).not.toContain('p-button-secondary');
    render(part('horn-1.pdf'), true);
    expect(button()!.classList).toContain('p-button-secondary');
  });

  it('is busy until the file is there, and usable again after an error', () => {
    const answer = new Subject<never>();
    download.mockReturnValue(answer);
    render(part('horn-1.pdf'));
    button()!.click();
    fixture.detectChanges();
    expect(button()!.disabled).toBe(true);

    answer.error(new Error('404'));
    fixture.detectChanges();
    expect(button()!.disabled).toBe(false);
    download.mockReturnValue(throwError(() => new Error('404')));
    button()!.click();
    expect(download).toHaveBeenCalledTimes(2);
    expect(saved).toEqual([]);
  });
});
