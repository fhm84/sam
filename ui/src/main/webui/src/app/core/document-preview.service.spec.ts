import { SecurityContext } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DomSanitizer } from '@angular/platform-browser';
import { firstValueFrom, of } from 'rxjs';

import { DocumentsApiService } from './api/documents-api.service';
import { DocumentPreviewService } from './document-preview.service';

describe('DocumentPreviewService', () => {
  async function load(type: string) {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x');
    TestBed.configureTestingModule({
      providers: [
        {
          provide: DocumentsApiService,
          useValue: { forTopLevel: () => '', download: () => of({ body: new Blob(['x'], { type }) }) },
        },
      ],
    });
    const { rawUrl, safeUrl } = await firstValueFrom(TestBed.inject(DocumentPreviewService).load('d1'));
    return { rawUrl, shown: TestBed.inject(DomSanitizer).sanitize(SecurityContext.RESOURCE_URL, safeUrl) };
  }

  afterEach(() => vi.restoreAllMocks());

  it('opens a PDF without the sidebar, as wide as the frame, and keeps the plain URL to revoke', async () => {
    expect(await load('application/pdf')).toEqual({ rawUrl: 'blob:x', shown: 'blob:x#navpanes=0&view=FitH' });
  });

  it('leaves an image as it is', async () => {
    expect((await load('image/png')).shown).toBe('blob:x');
  });
});
