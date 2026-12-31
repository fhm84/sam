import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { AntivirusStatus } from '../../model/datamodels';

@Injectable({ providedIn: 'root' })
export class AdminAntivirusApiService {
  private readonly http = inject(HttpClient);

  /** Whether uploads are scanned for viruses and how the scanner is; set in the server's configuration. */
  status(): Observable<AntivirusStatus> {
    return this.http.get<AntivirusStatus>('/api/admin/antivirus');
  }
}
