import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { CreateInstrumentation, Instrumentation, PartSuggestions } from '../../model/datamodels';

@Injectable({ providedIn: 'root' })
export class InstrumentationsApiService {
  private http = inject(HttpClient);


  private url(sheetId: string) {
    return `/api/sheets/${sheetId}/instrumentations`;
  }

  list(sheetId: string): Observable<Instrumentation[]> {
    return this.http.get<Instrumentation[]>(this.url(sheetId));
  }

  /** Parts to take over: another sheet's, an ensemble's, or without either the usual ones. */
  suggest(sheetId: string, from: { fromSheet?: string; fromEnsemble?: string }): Observable<PartSuggestions> {
    return this.http.get<PartSuggestions>(`${this.url(sheetId)}/suggestions`, { params: from });
  }

  load(sheetId: string, instrumentationId: string): Observable<Instrumentation> {
    return this.http.get<Instrumentation>(`${this.url(sheetId)}/${instrumentationId}`);
  }

  create(sheetId: string, data: CreateInstrumentation): Observable<Instrumentation> {
    return this.http.post<Instrumentation>(this.url(sheetId), data);
  }

  createBulk(sheetId: string, data: CreateInstrumentation[]): Observable<void> {
    return this.http.post<void>(`${this.url(sheetId)}/bulk`, data);
  }

  update(sheetId: string, instrumentationId: string, data: Instrumentation): Observable<void> {
    return this.http.put<void>(`${this.url(sheetId)}/${instrumentationId}`, data);
  }

  delete(sheetId: string, instrumentationId: string): Observable<void> {
    return this.http.delete<void>(`${this.url(sheetId)}/${instrumentationId}`);
  }
}
