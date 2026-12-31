import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import {
  CoverageCounts,
  CreateEnsemble,
  CreateEnsembleMembership,
  CreateEnsembleVoice,
  CreateVoiceOption,
  Ensemble,
  EnsembleCoverageStatus,
  EnsembleFilterRequest,
  EnsembleMembership,
  EnsembleVoice,
  NearCompleteSheet,
  PaginatedResponse,
  VoiceGap,
  VoiceRecommendation,
  VoiceOption,
} from '../../model/datamodels';
import { SKIP_ERROR_TOAST } from '../error.interceptor';

@Injectable({ providedIn: 'root' })
export class EnsemblesApiService {
  private http = inject(HttpClient);

  private readonly baseUrl = '/api/ensembles';

  // ── Ensembles ─────────────────────────────────────────
  find(filter: EnsembleFilterRequest = {}): Observable<PaginatedResponse<Ensemble>> {
    let params = new HttpParams();
    if (filter.page !== undefined) params = params.set('page', filter.page);
    if (filter.size !== undefined) params = params.set('size', filter.size);
    if (filter.name) params = params.set('name', filter.name);
    return this.http.get<PaginatedResponse<Ensemble>>(this.baseUrl, { params });
  }

  load(id: string): Observable<Ensemble> {
    return this.http.get<Ensemble>(`${this.baseUrl}/${id}`);
  }

  create(data: CreateEnsemble): Observable<Ensemble> {
    return this.http.post<Ensemble>(this.baseUrl, data);
  }

  update(id: string, data: Ensemble): Observable<void> {
    return this.http.put<void>(`${this.baseUrl}/${id}`, data);
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id}`);
  }

  // ── Coverage ──────────────────────────────────────────
  computeCoverage(ensembleId: string): Observable<EnsembleCoverageStatus> {
    return this.http.post<EnsembleCoverageStatus>(
      `${this.baseUrl}/${ensembleId}/coverage/compute`,
      null,
    );
  }

  /** 404 when the ensemble has no coverage (no voices): the caller says so, no message for it. */
  getCoverageStatus(ensembleId: string): Observable<EnsembleCoverageStatus> {
    return this.http.get<EnsembleCoverageStatus>(
      `${this.baseUrl}/${ensembleId}/coverage/status`,
      { context: new HttpContext().set(SKIP_ERROR_TOAST, true) },
    );
  }

  /** How many pieces the ensemble can play; like the two below for those who manage the ensemble. */
  coverageCounts(ensembleId: string): Observable<CoverageCounts> {
    return this.http.get<CoverageCounts>(`${this.baseUrl}/${ensembleId}/coverage/counts`);
  }

  /** In how many pieces each voice is missing, the most often missing first. */
  coverageGaps(ensembleId: string): Observable<VoiceGap[]> {
    return this.http.get<VoiceGap[]>(`${this.baseUrl}/${ensembleId}/coverage/gaps`);
  }

  /** The single voices, then the pairs of voices, that would make the most pieces playable. */
  coverageRecommendations(ensembleId: string): Observable<VoiceRecommendation[]> {
    return this.http.get<VoiceRecommendation[]>(`${this.baseUrl}/${ensembleId}/coverage/recommendations`);
  }

  /** The first `size` pieces that lack exactly one required voice, with `voiceId` those that lack this one. */
  nearCompleteSheets(ensembleId: string, size: number, voiceId?: string): Observable<PaginatedResponse<NearCompleteSheet>> {
    return this.http.get<PaginatedResponse<NearCompleteSheet>>(`${this.baseUrl}/${ensembleId}/coverage/near-complete`, {
      params: { size, ...(voiceId && { voice: voiceId }) },
    });
  }

  // ── Voices ────────────────────────────────────────────
  listVoices(ensembleId: string): Observable<EnsembleVoice[]> {
    return this.http.get<EnsembleVoice[]>(`${this.baseUrl}/${ensembleId}/voices`);
  }

  loadVoice(ensembleId: string, voiceId: string): Observable<EnsembleVoice> {
    return this.http.get<EnsembleVoice>(`${this.baseUrl}/${ensembleId}/voices/${voiceId}`);
  }

  createVoice(ensembleId: string, data: CreateEnsembleVoice): Observable<EnsembleVoice> {
    return this.http.post<EnsembleVoice>(`${this.baseUrl}/${ensembleId}/voices`, data);
  }

  updateVoice(ensembleId: string, voiceId: string, data: EnsembleVoice): Observable<void> {
    return this.http.put<void>(`${this.baseUrl}/${ensembleId}/voices/${voiceId}`, data);
  }

  deleteVoice(ensembleId: string, voiceId: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${ensembleId}/voices/${voiceId}`);
  }

  // ── Voice Options ─────────────────────────────────────
  listVoiceOptions(ensembleId: string, voiceId: string): Observable<VoiceOption[]> {
    return this.http.get<VoiceOption[]>(
      `${this.baseUrl}/${ensembleId}/voices/${voiceId}/options`,
    );
  }

  createVoiceOption(
    ensembleId: string,
    voiceId: string,
    data: CreateVoiceOption,
  ): Observable<VoiceOption> {
    return this.http.post<VoiceOption>(
      `${this.baseUrl}/${ensembleId}/voices/${voiceId}/options`,
      data,
    );
  }

  updateVoiceOption(
    ensembleId: string,
    voiceId: string,
    optionId: string,
    data: VoiceOption,
  ): Observable<void> {
    return this.http.put<void>(
      `${this.baseUrl}/${ensembleId}/voices/${voiceId}/options/${optionId}`,
      data,
    );
  }

  deleteVoiceOption(
    ensembleId: string,
    voiceId: string,
    optionId: string,
  ): Observable<void> {
    return this.http.delete<void>(
      `${this.baseUrl}/${ensembleId}/voices/${voiceId}/options/${optionId}`,
    );
  }

  // ── Members ───────────────────────────────────────────
  listMembers(ensembleId: string): Observable<EnsembleMembership[]> {
    return this.http.get<EnsembleMembership[]>(`${this.baseUrl}/${ensembleId}/members`);
  }

  addMember(ensembleId: string, data: CreateEnsembleMembership): Observable<EnsembleMembership> {
    return this.http.post<EnsembleMembership>(`${this.baseUrl}/${ensembleId}/members`, data);
  }

  updateMember(ensembleId: string, memberId: string, data: EnsembleMembership): Observable<EnsembleMembership> {
    return this.http.put<EnsembleMembership>(`${this.baseUrl}/${ensembleId}/members/${memberId}`, data);
  }

  deleteMember(ensembleId: string, memberId: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${ensembleId}/members/${memberId}`);
  }
}
