import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpContext, HttpParams, HttpResponse } from '@angular/common/http';
import { Observable } from 'rxjs';
import {
  CreateSheetMusic,
  CoverageResult,
  ExploreShelves,
  PaginatedResponse,
  Performance,
  SheetEnrichment,
  SheetFilterRequest,
  SheetMusic,
  SheetMusicSearchResult,
  TagCount,
} from '../../model/datamodels';
import { CONFLICT_SUMMARY } from '../error.interceptor';

@Injectable({ providedIn: 'root' })
export class SheetsApiService {
  private http = inject(HttpClient);

  private readonly baseUrl = '/api/sheets';

  find(filter: SheetFilterRequest = {}): Observable<PaginatedResponse<SheetMusicSearchResult>> {
    let params = new HttpParams();
    if (filter.page !== undefined) params = params.set('page', filter.page);
    if (filter.size !== undefined) params = params.set('size', filter.size);
    if (filter.query) params = params.set('q', filter.query);
    if (filter.title) params = params.set('title', filter.title);
    if (filter.composer) params = params.set('composer', filter.composer);
    if (filter.genre) params = params.set('genre', filter.genre);
    if (filter.titleStartsWith) params = params.set('titleStartsWith', filter.titleStartsWith);
    if (filter.ensemble) params = params.set('ensemble', filter.ensemble);
    filter.tags?.forEach((tag) => (params = params.append('tag', tag)));
    if (filter.tagMatch) params = params.set('tagMatch', filter.tagMatch);
    filter.difficulties?.forEach((level) => (params = params.append('difficulty', level)));
    if (filter.durationMin !== undefined) params = params.set('durationMin', filter.durationMin);
    if (filter.durationMax !== undefined) params = params.set('durationMax', filter.durationMax);
    filter.coverageStatuses?.forEach((status) => (params = params.append('coverageStatus', status)));
    if (filter.hasIssues !== undefined) params = params.set('hasIssues', filter.hasIssues);
    if (filter.notPlayedSince) params = params.set('notPlayedSince', filter.notPlayedSince);
    if (filter.favorite !== undefined) params = params.set('favorite', filter.favorite);
    filter.partCounts?.forEach((value) => (params = params.append('partCount', value)));
    filter.sortBy?.forEach((field) => (params = params.append('sortBy', field)));
    if (filter.sortOrder) params = params.set('sortOrder', filter.sortOrder);
    return this.http.get<PaginatedResponse<SheetMusicSearchResult>>(this.baseUrl, { params });
  }

  explore(ensembleId?: string): Observable<ExploreShelves> {
    let params = new HttpParams();
    if (ensembleId) params = params.set('ensemble', ensembleId);
    return this.http.get<ExploreShelves>(`${this.baseUrl}/explore`, { params });
  }

  surprise(ensembleId?: string): Observable<SheetMusicSearchResult | null> {
    let params = new HttpParams();
    if (ensembleId) params = params.set('ensemble', ensembleId);
    return this.http.get<SheetMusicSearchResult | null>(`${this.baseUrl}/explore/surprise`, { params });
  }

  load(id: string): Observable<SheetMusic> {
    return this.http.get<SheetMusic>(`${this.baseUrl}/${id}`);
  }

  create(data: CreateSheetMusic): Observable<SheetMusic> {
    return this.http.post<SheetMusic>(this.baseUrl, data, {
      context: new HttpContext().set(CONFLICT_SUMMARY, 'sheets.messages.duplicate'),
    });
  }

  update(id: string, data: SheetMusic): Observable<void> {
    return this.http.put<void>(`${this.baseUrl}/${id}`, data, {
      context: new HttpContext().set(CONFLICT_SUMMARY, 'sheets.messages.duplicate'),
    });
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id}`);
  }

  /** The tags of the sheets the caller reads, most used first. */
  getTags(): Observable<TagCount[]> {
    return this.http.get<TagCount[]>(`${this.baseUrl}/tags`);
  }

  getGenres(): Observable<string[]> {
    return this.http.get<string[]>(`${this.baseUrl}/genres`);
  }

  getAvailableLetters(genre?: string): Observable<string[]> {
    let params = new HttpParams();
    if (genre) params = params.set('genre', genre);
    return this.http.get<string[]>(`${this.baseUrl}/letters`, { params });
  }

  /** How well the sheet covers each ensemble, the best covered first, or only the given one. */
  getCoverage(sheetId: string, ensembleId?: string): Observable<CoverageResult[]> {
    let params = new HttpParams();
    if (ensembleId) params = params.set('ensemble', ensembleId);
    return this.http.get<CoverageResult[]>(`${this.baseUrl}/${sheetId}/coverage`, { params });
  }

  /** When and where the sheet was played, the latest first. */
  getPerformances(sheetId: string): Observable<Performance[]> {
    return this.http.get<Performance[]>(`${this.baseUrl}/${sheetId}/performances`);
  }

  favorite(id: string): Observable<void> {
    return this.http.post<void>(`${this.baseUrl}/${id}/favorite`, null);
  }

  unfavorite(id: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id}/favorite`);
  }

  addTags(id: string, tags: string[]): Observable<void> {
    return this.http.post<void>(`${this.baseUrl}/${id}/tags`, tags);
  }

  removeTags(id: string, tags: string[]): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id}/tags`, { body: tags });
  }

  enrich(id: string): Observable<SheetEnrichment> {
    return this.http.post<SheetEnrichment>(`${this.baseUrl}/${id}/enrich`, null);
  }

  export(id: string, format: 'ZIP' | 'JSON' | 'CSV' = 'ZIP'): Observable<HttpResponse<Blob>> {
    const params = new HttpParams().set('format', format);
    return this.http.get(`${this.baseUrl}/${id}/export`, {
      params,
      responseType: 'blob',
      observe: 'response',
    });
  }

  /** Several sheets in one file, in this order. */
  exportSheets(sheetIds: string[], format: 'ZIP' | 'JSON' | 'CSV' = 'ZIP'): Observable<HttpResponse<Blob>> {
    return this.http.post(
      `${this.baseUrl}/bulk-export`,
      { sheetIds, format },
      { responseType: 'blob', observe: 'response' },
    );
  }
}
