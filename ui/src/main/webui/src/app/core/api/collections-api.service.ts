import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpContext, HttpParams, HttpResponse } from '@angular/common/http';
import { Observable } from 'rxjs';
import { CONFLICT_SUMMARY } from '../error.interceptor';
import {
  AddSheetsResult,
  Attachment,
  CollectionInstrument,
  CollectionItem,
  CopyCollection,
  CreateCollectionItem,
  DraftTextResult,
  MyCollection,
  NextConcert,
  PaginatedResponse,
  PaginationRequest,
  PartsFormat,
  RunningOrder,
  SetlistSuggestions,
  SheetCollection,
  SheetCollectionFilterRequest,
  SuggestSetlistItemsRequest,
} from '../../model/datamodels';

@Injectable({ providedIn: 'root' })
export class CollectionsApiService {
  private http = inject(HttpClient);

  private readonly baseUrl = '/api/sheet-collections';

  // ── Collections ───────────────────────────────────────
  find(
    filter: SheetCollectionFilterRequest = {},
  ): Observable<PaginatedResponse<SheetCollection>> {
    let params = new HttpParams();
    if (filter.page !== undefined) params = params.set('page', filter.page);
    if (filter.size !== undefined) params = params.set('size', filter.size);
    if (filter.name) params = params.set('name', filter.name);
    if (filter.query) params = params.set('query', filter.query);
    if (filter.type) params = params.set('type', filter.type);
    if (filter.archived) params = params.set('archived', true);
    if (filter.writable) params = params.set('writable', true);
    return this.http.get<PaginatedResponse<SheetCollection>>(this.baseUrl, { params });
  }

  load(id: string): Observable<SheetCollection> {
    return this.http.get<SheetCollection>(`${this.baseUrl}/${id}`);
  }

  /** When each item comes up and when it ends, over all items (also those a filter leaves out). */
  runningOrder(id: string): Observable<RunningOrder> {
    return this.http.get<RunningOrder>(`${this.baseUrl}/${id}/running-order`);
  }

  /** The instruments with parts in the collection, with their piece counts (for those who share). */
  instruments(id: string): Observable<CollectionInstrument[]> {
    return this.http.get<CollectionInstrument[]>(`${this.baseUrl}/${id}/instruments`);
  }

  create(data: SheetCollection): Observable<SheetCollection> {
    return this.http.post<SheetCollection>(this.baseUrl, data);
  }

  update(id: string, data: SheetCollection): Observable<void> {
    return this.http.put<void>(`${this.baseUrl}/${id}`, data);
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id}`);
  }

  /** A copy with its pieces and texts, never released. */
  copy(id: string, copy: CopyCollection): Observable<SheetCollection> {
    return this.http.post<SheetCollection>(`${this.baseUrl}/${id}/copy`, copy);
  }

  /** Takes the collection out of the lists, or with `false` puts it back; it stays as it is. */
  setArchived(id: string, archived: boolean): Observable<void> {
    const url = `${this.baseUrl}/${id}/archive`;
    return archived
      ? // Refused only for an ensemble's collection for trying out pieces
        this.http.post<void>(url, null, {
          context: new HttpContext().set(CONFLICT_SUMMARY, 'collections.archive.isTrial'),
        })
      : this.http.delete<void>(url);
  }

  /** The collections released to the caller's ensembles, for their home page; empty without a seat. */
  myCollections(): Observable<MyCollection[]> {
    return this.http.get<MyCollection[]>('/api/me/collections');
  }

  /** The caller's soonest dated setlist, for the start page; `null` when there is none. */
  nextConcert(): Observable<NextConcert | null> {
    return this.http.get<NextConcert | null>('/api/me/collections/next-concert');
  }

  // ── Collection Items ──────────────────────────────────
  listItems(
    collectionId: string,
    pagination: PaginationRequest = {},
    myPartsOnly = false,
  ): Observable<PaginatedResponse<CollectionItem>> {
    let params = new HttpParams();
    if (pagination.page !== undefined) params = params.set('page', pagination.page);
    if (pagination.size !== undefined) params = params.set('size', pagination.size);
    if (myPartsOnly) params = params.set('myPartsOnly', 'true');
    return this.http.get<PaginatedResponse<CollectionItem>>(
      `${this.baseUrl}/${collectionId}/items`,
      { params },
    );
  }

  addItem(collectionId: string, data: CreateCollectionItem): Observable<void> {
    return this.http.post<void>(`${this.baseUrl}/${collectionId}/items`, data);
  }

  /** Adds the sheets at the end, in this order; those already in the collection are left out. */
  addSheets(collectionId: string, sheetIds: string[]): Observable<AddSheetsResult> {
    return this.http.post<AddSheetsResult>(`${this.baseUrl}/${collectionId}/items/bulk`, { sheetIds });
  }

  updateItem(collectionId: string, itemId: string, data: CollectionItem): Observable<void> {
    return this.http.put<void>(`${this.baseUrl}/${collectionId}/items/${itemId}`, data);
  }

  removeItem(collectionId: string, itemId: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${collectionId}/items/${itemId}`);
  }

  uploadAttachment(collectionId: string, itemId: string, file: File): Observable<Attachment> {
    const body = new FormData();
    body.append('file', file, file.name);
    return this.http.post<Attachment>(
      `${this.baseUrl}/${collectionId}/items/${itemId}/attachment`,
      body,
    );
  }

  removeAttachment(collectionId: string, itemId: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${collectionId}/items/${itemId}/attachment`);
  }

  reorderItems(collectionId: string, orderedIds: string[]): Observable<void> {
    return this.http.put<void>(`${this.baseUrl}/${collectionId}/items/order`, orderedIds);
  }

  // ── Export ────────────────────────────────────────────
  export(
    id: string,
    format: 'ZIP' | 'JSON' | 'CSV' = 'ZIP',
    includeTextItems = true,
    includeTextAttachments = false,
  ): Observable<HttpResponse<Blob>> {
    const params = new HttpParams()
      .set('format', format)
      .set('includeTextItems', includeTextItems)
      .set('includeTextAttachments', includeTextAttachments);
    return this.http.get(`${this.baseUrl}/${id}/export`, {
      params,
      responseType: 'blob',
      observe: 'response',
    });
  }

  // ── My parts ──────────────────────────────────────────
  /** The formats {@link downloadMyParts} offers, the same for every collection. */
  partsFormats(): Observable<PartsFormat[]> {
    return this.http.get<PartsFormat[]>(`${this.baseUrl}/parts-formats`);
  }

  /**
   * The caller's parts across the collection, optionally with stand-ins; 204 (no body) when none has a
   * file. The `Parts-Format` header names the format sent: the ZIP when the parts don't fit `format`.
   */
  downloadMyParts(
    id: string,
    standIn = false,
    format = 'ZIP',
  ): Observable<HttpResponse<Blob>> {
    const params = new HttpParams().set('standIn', standIn).set('format', format);
    return this.http.get(`${this.baseUrl}/${id}/my-parts`, {
      params,
      responseType: 'blob',
      observe: 'response',
    });
  }

  // ── TOC export ────────────────────────────────────────
  downloadToc(collectionId: string, includeTextItems = true): Observable<HttpResponse<Blob>> {
    const params = new HttpParams().set('includeTextItems', includeTextItems);
    return this.http.get(`${this.baseUrl}/${collectionId}/toc`, {
      params,
      responseType: 'blob',
      observe: 'response',
    });
  }

  // ── GEMA setlist export ───────────────────────────────
  downloadGemaSetlist(collectionId: string): Observable<HttpResponse<Blob>> {
    return this.http.get(`${this.baseUrl}/${collectionId}/gema-setlist`, {
      responseType: 'blob',
      observe: 'response',
    });
  }

  /** The GEMA setlists of all concerts from one day to another, as a ZIP; 204 (no body) when there was none. */
  downloadGemaSetlists(from: string, to: string, ensembleId?: string): Observable<HttpResponse<Blob>> {
    let params = new HttpParams().set('from', from).set('to', to);
    if (ensembleId) params = params.set('ensemble', ensembleId);
    return this.http.get(`${this.baseUrl}/gema-setlists`, {
      params,
      responseType: 'blob',
      observe: 'response',
    });
  }

  // ── AI setlist assistant ──────────────────────────────
  suggestItems(collectionId: string, request: SuggestSetlistItemsRequest): Observable<SetlistSuggestions> {
    return this.http.post<SetlistSuggestions>(
      `${this.baseUrl}/${collectionId}/ai/suggest-items`,
      request,
    );
  }

  draftText(collectionId: string, itemId: string, language = 'en'): Observable<DraftTextResult> {
    const params = new HttpParams().set('language', language);
    return this.http.post<DraftTextResult>(
      `${this.baseUrl}/${collectionId}/items/${itemId}/ai/draft-text`,
      {},
      { params },
    );
  }

  // ── Reverse lookup ────────────────────────────────────
  getCollectionsForSheet(
    sheetId: string,
    pagination: PaginationRequest = {},
  ): Observable<PaginatedResponse<SheetCollection>> {
    let params = new HttpParams();
    if (pagination.page !== undefined) params = params.set('page', pagination.page);
    if (pagination.size !== undefined) params = params.set('size', pagination.size);
    return this.http.get<PaginatedResponse<SheetCollection>>(
      `/api/sheets/${sheetId}/collections`,
      { params },
    );
  }
}
