import { HttpResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';

import { DocumentsApiService } from '../../core/api/documents-api.service';
import { MyPartsApiService } from '../../core/api/my-parts-api.service';
import { TranslationService } from '../../core/translation.service';
import { MyPartsPage } from './my-parts-page';

const part = (id: string, label: string, files: string[]) => ({
  id,
  instrument: { id: 'HORN', name: 'Horn' },
  partLabel: label,
  attachments: files.map((name) => ({ id: name, displayName: name })),
});
const SHEET = {
  id: 's1',
  title: 'March',
  myInstrumentations: [part('p1', '1.', ['horn-1.pdf']), part('p2', '2.', ['b.mp3', 'a.pdf']), part('p3', '3.', [])],
};

describe('MyPartsPage', () => {
  let download: ReturnType<typeof vi.fn>;
  let fixture: ComponentFixture<MyPartsPage>;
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
        provideRouter([]),
        { provide: MyPartsApiService, useValue: { find: () => of({ data: [SHEET], totalCount: 1 }) } },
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
    fixture = TestBed.createComponent(MyPartsPage);
    fixture.detectChanges();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    document.body.querySelectorAll('.p-menu').forEach((e) => e.remove());
  });

  const button = (id: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(`[data-testid="btn-my-part-${id}"] button`);

  it("downloads a part's only file on a tap", () => {
    expect(button('p1')!.getAttribute('aria-label')).toBe('myParts.download Horn 1.');
    button('p1')!.click();
    expect(download).toHaveBeenCalledExactlyOnceWith('/s1/p1', 'horn-1.pdf');
    expect(saved).toEqual(['horn-1.pdf']);
  });

  it('lists several files by name to choose from', async () => {
    expect(button('p2')!.getAttribute('aria-label')).toBe('myParts.chooseFile Horn 2. 2');
    button('p2')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(download).not.toHaveBeenCalled();
    const items = [...document.querySelectorAll<HTMLElement>('.p-menu-item')];
    expect(items.map((i) => i.textContent!.trim())).toEqual(['a.pdf', 'b.mp3']);
    items[1].querySelector<HTMLElement>('.p-menu-item-content')!.click();
    expect(download).toHaveBeenCalledExactlyOnceWith('/s1/p2', 'b.mp3');
  });

  it('shows a part without a file as such, and not as a button', () => {
    expect(button('p3')).toBeNull();
    const label = (fixture.nativeElement as HTMLElement).querySelector('[data-testid="my-part-without-file-p3"]');
    expect(label!.textContent!.trim()).toBe('myParts.withoutFile Horn 3.');
  });

  it('is busy until the file is there, for that part only, and usable again after an error', () => {
    const answer = new Subject<never>();
    download.mockReturnValue(answer);
    button('p1')!.click();
    fixture.detectChanges();
    expect([button('p1')!.disabled, button('p2')!.disabled]).toEqual([true, false]);

    answer.error(new Error('404'));
    fixture.detectChanges();
    expect(button('p1')!.disabled).toBe(false);
    download.mockReturnValue(throwError(() => new Error('404')));
    button('p1')!.click();
    expect(download).toHaveBeenCalledTimes(2);
    expect(saved).toEqual([]);
  });
});
