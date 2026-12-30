import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { ActivityEntry, InboxStats } from '../../model/datamodels';

/** The inbox on the start page, for the librarian and the admin. */
@Injectable({ providedIn: 'root' })
export class HomeApiService {
  private readonly http = inject(HttpClient);

  private readonly baseUrl = '/api/home';

  inboxStats(): Observable<InboxStats> {
    return this.http.get<InboxStats>(`${this.baseUrl}/inbox-stats`);
  }

  /** What happened in the last 30 days, newest first. */
  activity(): Observable<ActivityEntry[]> {
    return this.http.get<ActivityEntry[]>(`${this.baseUrl}/activity`);
  }
}
