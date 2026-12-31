import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpContext } from '@angular/common/http';
import { Observable } from 'rxjs';
import { AntivirusStatus, StoredFilesScan } from '../../model/datamodels';
import { SKIP_ERROR_TOAST } from '../error.interceptor';

@Injectable({ providedIn: 'root' })
export class AdminAntivirusApiService {
  private readonly http = inject(HttpClient);

  /** Whether uploads are scanned for viruses and how the scanner is; set in the server's configuration. */
  status(): Observable<AntivirusStatus> {
    return this.http.get<AntivirusStatus>('/api/admin/antivirus');
  }

  /** The scan of the stored files: the one that runs, or else the last one. */
  storedFiles(): Observable<StoredFilesScan> {
    return this.http.get<StoredFilesScan>('/api/admin/antivirus/stored-files', {
      context: new HttpContext().set(SKIP_ERROR_TOAST, true),
    });
  }

  /** Starts scanning every stored file in the background, unless a scan runs; read-only. */
  scanStoredFiles(): Observable<StoredFilesScan> {
    return this.http.post<StoredFilesScan>('/api/admin/antivirus/stored-files', null);
  }
}
