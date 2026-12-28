import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpContext, HttpEventType, HttpParams, HttpResponse } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import {
  Attachment,
  AttachmentType,
  ClassificationApplyRequest,
  ClassificationApplyResult,
  DocumentDownload,
  DocumentFilterRequest,
  DocumentLinksRequest,
  DocumentsAssignRequest,
  DownloadFormat,
  PaginatedResponse,
  SheetClassification,
} from '../../model/datamodels';
import { CONFLICT_SUMMARY, SKIP_ERROR_TOAST } from '../error.interceptor';

/** Target ID that stands for the sheet itself in {@link DocumentsApiService.addLinks}. */
export const SHEET_LEVEL_TARGET = 'sheet';

export interface UploadProgress {
  type: 'progress' | 'complete';
  progress?: number;
  attachment?: Attachment;
}

@Injectable({ providedIn: 'root' })
export class DocumentsApiService {
  private http = inject(HttpClient);


  list(
    basePath: string,
    filter: DocumentFilterRequest = {},
  ): Observable<PaginatedResponse<Attachment>> {
    let params = new HttpParams();
    if (filter.page !== undefined) params = params.set('page', filter.page);
    if (filter.size !== undefined) params = params.set('size', filter.size);
    return this.http.get<PaginatedResponse<Attachment>>(basePath, { params });
  }

  /** Documents not linked yet, the newest first unless sorted by `created`, `filename` or `size`. */
  listUnlinked(filter: DocumentFilterRequest = {}): Observable<PaginatedResponse<DocumentDownload>> {
    let params = new HttpParams();
    if (filter.page !== undefined) params = params.set('page', filter.page);
    if (filter.size !== undefined) params = params.set('size', filter.size);
    if (filter.query) params = params.set('q', filter.query);
    for (const field of filter.sortBy ?? []) params = params.append('sortBy', field);
    if (filter.sortOrder) params = params.set('sortOrder', filter.sortOrder);
    return this.http.get<PaginatedResponse<DocumentDownload>>(`${this.forTopLevel()}/unlinked`, { params });
  }

  download(basePath: string, docIdentifier: string): Observable<HttpResponse<Blob>> {
    return this.http.get(`${basePath}/${docIdentifier}`, {
      observe: 'response',
      responseType: 'blob',
    });
  }

  /** The file of a document or attachment to show in the app: not a download in the event log. */
  preview(docIdentifier: string): Observable<HttpResponse<Blob>> {
    return this.http.get(`${this.forTopLevel()}/${docIdentifier}`, {
      observe: 'response',
      responseType: 'blob',
      params: { preview: true },
    });
  }

  upload(basePath: string, file: File, type?: AttachmentType, context?: HttpContext): Observable<UploadProgress> {
    const formData = new FormData();
    formData.append('file', file);
    if (type) formData.append('type', type);

    return this.http
      .post<Attachment>(basePath, formData, {
        observe: 'events',
        reportProgress: true,
        context,
      })
      .pipe(
        map((event) => {
          if (event.type === HttpEventType.UploadProgress) {
            return {
              type: 'progress' as const,
              progress: Math.round((event.loaded / (event.total || 1)) * 100),
            };
          }
          if (event.type === HttpEventType.Response) {
            return { type: 'complete' as const, attachment: event.body ?? undefined };
          }
          return { type: 'progress' as const, progress: 0 };
        }),
      );
  }

  /**
   * Link a document to a sheet and optionally an instrumentation; for an attachment ID, move the
   * attachment there (relink). To link to further places, use {@link addLinks}.
   * Expects: POST /api/documents/{documentId}/link  { sheetId, instrumentationId?, type? }
   */
  linkToSheet(
    documentId: string,
    sheetId: string,
    instrumentationId?: string,
    type?: AttachmentType,
  ): Observable<void> {
    const body: Record<string, string> = { sheetId };
    if (instrumentationId) body['instrumentationId'] = instrumentationId;
    if (type) body['attachmentType'] = type;
    return this.http.post<void>(`${this.forTopLevel()}/${documentId}/link`, body);
  }

  /**
   * Removes the link and keeps the file, which returns to the uploads unless it is linked elsewhere, too.
   * Expects: POST /api/documents/{attachmentId}/link  {}
   */
  returnToUploads(attachmentId: string): Observable<void> {
    return this.http.post<void>(`${this.forTopLevel()}/${attachmentId}/link`, {});
  }

  /**
   * Link a document (or an attachment's document) to several places of one sheet in one request.
   * Adds links and moves none; places that already have the document are skipped.
   * Expects: POST /api/documents/{id}/links  { sheetId, sheetLevel, instrumentationIds, attachmentType? }
   */
  addLinks(
    documentId: string,
    sheetId: string,
    targetIds: Iterable<string>,
    type?: AttachmentType,
  ): Observable<Attachment[]> {
    const ids = [...targetIds];
    const body: DocumentLinksRequest = {
      sheetId,
      sheetLevel: ids.includes(SHEET_LEVEL_TARGET),
      instrumentationIds: ids.filter((id) => id !== SHEET_LEVEL_TARGET),
    };
    if (type) body.attachmentType = type;
    return this.http.post<Attachment[]>(`${this.forTopLevel()}/${documentId}/links`, body);
  }

  /** Links several documents to one sheet and its parts, also new ones: all of them, or none. */
  assign(request: DocumentsAssignRequest): Observable<Attachment[]> {
    return this.http.post<Attachment[]>(`${this.forTopLevel()}/assign`, request);
  }

  downloadBatch(
    basePath: string,
    type?: AttachmentType,
    includeInstrumentations = false,
    format: DownloadFormat = 'ZIP',
  ): Observable<HttpResponse<Blob>> {
    let params = new HttpParams();
    if (type) params = params.set('type', type);
    if (includeInstrumentations) params = params.set('includeInstrumentations', 'true');
    if (format !== 'ZIP') params = params.set('format', format);
    return this.http.get(`${basePath}/batch`, {
      observe: 'response',
      responseType: 'blob',
      params,
    });
  }

  downloadBatchByIds(
    ids: string[],
    format: DownloadFormat = 'ZIP',
    baseName?: string,
  ): Observable<HttpResponse<Blob>> {
    return this.http.post(`${this.forTopLevel()}/batch`, { ids, format, baseName }, {
      observe: 'response',
      responseType: 'blob',
    });
  }

  /** `quiet`: the caller tells the user about a failure, so no toast appears. */
  classify(documentId: string, quiet = false): Observable<SheetClassification> {
    return this.http.post<SheetClassification>(
      `${this.forTopLevel()}/${documentId}/classify`,
      null,
      { context: new HttpContext().set(SKIP_ERROR_TOAST, quiet) },
    );
  }

  apply(documentId: string, request: ClassificationApplyRequest): Observable<ClassificationApplyResult> {
    return this.http.post<ClassificationApplyResult>(
      `${this.forTopLevel()}/${documentId}/apply`,
      request,
      { context: new HttpContext().set(CONFLICT_SUMMARY, 'sheets.messages.duplicate') },
    );
  }

  delete(basePath: string, docIdentifier: string): Observable<void> {
    return this.http.delete<void>(`${basePath}/${docIdentifier}`);
  }

  // Convenience methods for common base paths
  forSheets(sheetId: string) {
    return `/api/sheets/${sheetId}/documents`;
  }

  forInstrumentations(sheetId: string, instrumentationId: string) {
    return `/api/sheets/${sheetId}/instrumentations/${instrumentationId}/documents`;
  }

  forTopLevel() {
    return '/api/documents';
  }
}
