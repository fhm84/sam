import { inject, Injectable } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { map, Observable } from 'rxjs';
import { DocumentsApiService } from './api/documents-api.service';

/**
 * Loads a document as a sanitized blob URL suitable for use in
 * an <iframe> or <img> [src] binding.
 *
 * The caller is responsible for revoking the raw URL via
 * `URL.revokeObjectURL(rawUrl)` when it is no longer needed.
 */
export interface PreviewBlob {
  safeUrl: SafeResourceUrl;
  rawUrl: string;
}

/**
 * For the browser's PDF viewer: no sidebar and the page as wide as the frame, so that the title and
 * the part's name are legible. Chrome and Edge follow this; a viewer that doesn't, ignores it.
 */
const PDF_VIEW = '#navpanes=0&view=FitH';

@Injectable({ providedIn: 'root' })
export class DocumentPreviewService {
  private readonly documentsApi = inject(DocumentsApiService);
  private readonly sanitizer = inject(DomSanitizer);

  /** `documentId`: a document's or an attachment's. */
  load(documentId: string): Observable<PreviewBlob> {
    return this.documentsApi
      .preview(documentId)
      .pipe(
        map((response) => {
          const blob = response.body!;
          const rawUrl = URL.createObjectURL(blob);
          const url = blob.type.startsWith('application/pdf') ? rawUrl + PDF_VIEW : rawUrl;
          return {
            rawUrl,
            safeUrl: this.sanitizer.bypassSecurityTrustResourceUrl(url),
          };
        }),
      );
  }
}
