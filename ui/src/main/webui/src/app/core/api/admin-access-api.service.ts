import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { AccessStatus } from '../../model/datamodels';

@Injectable({ providedIn: 'root' })
export class AdminAccessApiService {
  private readonly http = inject(HttpClient);

  /** Whether members read only what is released to them; set in the server's configuration. */
  status(): Observable<AccessStatus> {
    return this.http.get<AccessStatus>('/api/admin/access');
  }
}
