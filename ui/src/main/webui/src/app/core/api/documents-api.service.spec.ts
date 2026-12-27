import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { DocumentsApiService } from './documents-api.service';

describe('DocumentsApiService', () => {
  it('tells the server apart what is shown and what is downloaded', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const api = TestBed.inject(DocumentsApiService);
    const http = TestBed.inject(HttpTestingController);

    api.preview('d1').subscribe();
    http.expectOne('/api/documents/d1?preview=true').flush(new Blob());
    api.download(api.forTopLevel(), 'd1').subscribe();
    http.expectOne('/api/documents/d1').flush(new Blob());
    http.verify();
  });
});
