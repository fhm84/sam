import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { MessageService } from '@openng/optimus-ui/api';
import { Subject } from 'rxjs';

import { DocumentsApiService, UploadProgress } from './api/documents-api.service';
import { SKIP_ERROR_TOAST } from './error.interceptor';
import { TranslationService } from './translation.service';
import { DocumentUploadQueue } from './document-upload-queue';

const file = (name: string) => new File(['x'], name);

describe('DocumentUploadQueue', () => {
  let requests: { path: string; name: string; type: unknown; context: any; reply: Subject<UploadProgress> }[];
  let messages: any[];
  let finished: string[];
  let queue: DocumentUploadQueue;

  beforeEach(() => {
    requests = [];
    messages = [];
    finished = [];
    const upload = (path: string, f: File, type: unknown, context: unknown) => {
      const reply = new Subject<UploadProgress>();
      requests.push({ path, name: f.name, type, context, reply });
      return reply;
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: DocumentsApiService, useValue: { upload } },
        { provide: MessageService, useValue: { add: (m: unknown) => messages.push(m) } },
        { provide: TranslationService, useValue: { t: (k: string, p?: object) => (p ? `${k} ${JSON.stringify(p)}` : k) } },
      ],
    });
    queue = TestBed.inject(DocumentUploadQueue);
    queue.finished.subscribe((path) => finished.push(path));
  });

  function succeed(i: number): void {
    requests[i].reply.next({ type: 'complete' });
    requests[i].reply.complete();
  }

  function refuseWithCode(i: number, status: number, code: string, subject?: string): void {
    requests[i].reply.error(new HttpErrorResponse({ status, error: { message: 'English', code, subject } }));
  }

  function refuse(i: number, status: number, message?: string): void {
    requests[i].reply.error(new HttpErrorResponse({ status, error: message ? { message } : null }));
  }

  it('uploads every file, one after the other, and reports once', () => {
    queue.add('/sheet', [file('a.pdf'), file('b.pdf'), file('c.pdf')]);
    expect(requests.map((r) => r.name)).toEqual(['a.pdf']);
    expect(queue.uploadsTo('/sheet').map((u) => u.filename)).toEqual(['a.pdf', 'b.pdf', 'c.pdf']);

    requests[0].reply.next({ type: 'progress', progress: 40 });
    expect(queue.uploadsTo('/sheet')[0].progress()).toBe(40);

    succeed(0);
    succeed(1);
    expect(messages).toEqual([]);
    expect(finished).toEqual([]);
    succeed(2);

    expect(requests.map((r) => r.name)).toEqual(['a.pdf', 'b.pdf', 'c.pdf']);
    expect(messages).toEqual([{ severity: 'success', summary: 'sheets.detail.uploadsComplete {"count":3}' }]);
    expect(finished).toEqual(['/sheet']);
    expect(queue.uploadsTo('/sheet')).toEqual([]);
  });

  it('goes on after a refused file and names it with the reason', () => {
    queue.add('/sheet', [file('a.exe'), file('b.pdf'), file('c.pdf')]);
    refuse(0, 400, 'Uploaded file is empty');
    succeed(1);
    refuse(2, 500);

    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({
      severity: 'error',
      summary: 'sheets.detail.uploadsIncomplete {"failed":2,"count":3}',
      detail: 'a.exe: Uploaded file is empty\nc.pdf',
      sticky: true,
    });
    expect(finished).toEqual(['/sheet']);
    // The message names the file: no "request failed" toast next to it
    expect(requests[0].context.get(SKIP_ERROR_TOAST)).toBe(true);
  });

  it('says when a file is too large, which the server answers without a message', () => {
    queue.add('/sheet', [file('scan.pdf')]);
    refuse(0, 413);
    expect(messages[0].detail).toBe('scan.pdf: errors.fileTooLarge');
  });

  it('names each file the virus scan refused, and why', () => {
    queue.add('/sheet', [file('a.pdf'), file('b.pdf')]);
    refuseWithCode(0, 422, 'INFECTED_FILE', 'Eicar-Test-Signature');
    refuseWithCode(1, 503, 'SCAN_UNAVAILABLE');

    expect(messages[0].detail.split('\n')).toEqual([
      'a.pdf: errors.codes.INFECTED_FILE {"subject":"Eicar-Test-Signature"}',
      'b.pdf: errors.codes.SCAN_UNAVAILABLE {"subject":""}',
    ]);
  });

  it('says so briefly for a single file', () => {
    queue.add('/sheet', [file('a.pdf')]);
    succeed(0);
    queue.add('/sheet', [file('b.exe')]);
    refuse(1, 400);
    expect(messages.map((m) => m.summary)).toEqual(['sheets.detail.uploadComplete', 'sheets.detail.uploadFailed']);
  });

  it('reports per sheet or part, counting files added while others were on their way', () => {
    queue.add('/sheet', [file('a.pdf')]);
    queue.add('/part', [file('p.pdf')]);
    queue.add('/sheet', [file('b.pdf')]);
    expect(queue.uploadsTo('/part').map((u) => u.filename)).toEqual(['p.pdf']);
    succeed(0);
    succeed(1);
    expect(finished).toEqual(['/part']);
    succeed(2);
    expect(finished).toEqual(['/part', '/sheet']);
    expect(messages.map((m) => m.summary)).toEqual([
      'sheets.detail.uploadComplete',
      'sheets.detail.uploadsComplete {"count":2}',
    ]);
  });

  it('sends the document type along and lists the files for every place', () => {
    queue.add('/sheet', [file('a.pdf')], 'SCORE' as never);
    queue.add('/documents', [file('b.pdf')]);
    expect(queue.active().map((u) => u.filename)).toEqual(['a.pdf', 'b.pdf']);
    succeed(0);
    expect(requests.map((r) => r.type)).toEqual(['SCORE', undefined]);
    expect(queue.active().map((u) => u.filename)).toEqual(['b.pdf']);
  });

  it('does nothing without files', () => {
    queue.add('/sheet', []);
    expect(requests).toEqual([]);
    expect(messages).toEqual([]);
  });
});
