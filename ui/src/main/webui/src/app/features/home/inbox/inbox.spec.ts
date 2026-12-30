import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { FileUpload } from '@openng/optimus-ui/fileupload';
import { By } from '@angular/platform-browser';
import { of, Subject, throwError } from 'rxjs';

import { DocumentsApiService } from '../../../core/api/documents-api.service';
import { HomeApiService } from '../../../core/api/home-api.service';
import { DocumentUploadQueue } from '../../../core/document-upload-queue';
import { TranslationService } from '../../../core/translation.service';
import { ActivityEntry, InboxStats } from '../../../model/datamodels';
import { toLocalDateString } from '../../../shared/utils/date.utils';
import { Inbox } from './inbox';

const daysAgo = (days: number) => {
  const day = new Date();
  day.setDate(day.getDate() - days);
  return toLocalDateString(day) as unknown as Date;
};

describe('Inbox', () => {
  const finished = new Subject<string>();
  const add = vi.fn();
  let api: { inboxStats: ReturnType<typeof vi.fn>; activity: ReturnType<typeof vi.fn> };

  function render(stats: InboxStats | null, activity: ActivityEntry[] = []) {
    api = {
      inboxStats: vi.fn(() => (stats ? of(stats) : throwError(() => new Error('500')))),
      activity: vi.fn(() => of(activity)),
    };
    add.mockClear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        { provide: HomeApiService, useValue: api },
        { provide: DocumentsApiService, useValue: { forTopLevel: () => '/api/documents' } },
        { provide: DocumentUploadQueue, useValue: { finished, uploadsTo: () => [], add } },
        {
          provide: TranslationService,
          useValue: {
            t: (k: string, p?: object) => [k.replace('home.inbox.', ''), ...Object.values(p ?? {})].join('|'),
            locale: signal('de'),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(Inbox);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    return {
      fixture,
      find: (id: string) => element.querySelector<HTMLElement>(`[data-testid="${id}"]`),
      numbers: () => Array.from(element.querySelectorAll('.inbox-number'), (e) => e.textContent),
      entries: () =>
        Array.from(element.querySelectorAll('.inbox-entry'), (row) => [
          row.querySelector('.inbox-entry-text')!.textContent,
          row.querySelector('a')?.getAttribute('href') ?? null,
          row.querySelector('.inbox-hint')!.textContent,
        ]),
    };
  }

  it('counts what waits and what is new, and missing locations only if the archive uses them', () => {
    const { numbers, find } = render({ unassignedDocuments: 12, newSheets: 3 });
    expect(numbers()).toEqual(['12', '3']);
    expect(find('inbox-no-location')).toBeNull();
    TestBed.resetTestingModule();

    expect(render({ unassignedDocuments: 0, newSheets: 0, partsWithoutLocation: 0 }).numbers()).toEqual(['0', '0', '0']);
  });

  it('leaves the focus at the top of the page, not on the upload button', () => {
    const { find } = render({ unassignedDocuments: 0, newSheets: 0 });
    const button = find('inbox-upload')!.querySelector('button')!;
    expect(button.hasAttribute('autofocus')).toBe(false);
  });

  it('says what happened, with the way to it', () => {
    const { entries } = render({}, [
      { type: 'SHEETS_ADDED', day: daysAgo(0), count: 1, entityId: 's1', name: 'March' },
      { type: 'SHEETS_ADDED', day: daysAgo(1), count: 715 },
      { type: 'DOCUMENTS_CLASSIFIED', day: daysAgo(1), count: 2, entityId: 's2', name: 'Waltz' },
      { type: 'DOCUMENTS_CLASSIFIED', day: daysAgo(3), count: 1 },
      { type: 'MEMBERS_JOINED', day: daysAgo(3), count: 1, entityId: 'm1', name: 'Anna', ensembleId: 'e1', ensembleName: 'Band' },
      { type: 'MEMBERS_LEFT', day: daysAgo(3), count: 4, ensembleId: 'e2' },
    ]);

    expect(entries()).toEqual([
      ['SHEETS_ADDED.one|1|March|deletedEnsemble', '/sheets/s1', 'heute'],
      ['SHEETS_ADDED.many|715||deletedEnsemble', '/explore', 'gestern'],
      ['DOCUMENTS_CLASSIFIED.manyNamed|2|Waltz|deletedEnsemble', '/sheets/s2', 'gestern'],
      ['DOCUMENTS_CLASSIFIED.oneUnnamed|1||deletedEnsemble', null, 'vor 3 Tagen'],
      ['MEMBERS_JOINED.one|1|Anna|Band', '/admin/ensembles/e1', 'vor 3 Tagen'],
      ['MEMBERS_LEFT.many|4||deletedEnsemble', null, 'vor 3 Tagen'],
    ]);
  });

  it('still shows the activity when the numbers fail to load', () => {
    const { find } = render(null, []);

    expect(find('inbox-stats')).toBeNull();
    expect(find('inbox-activity')!.textContent).toContain('noActivity');
  });

  it('uploads to the unassigned documents, and counts again once they are through', () => {
    const { fixture } = render({ unassignedDocuments: 0, newSheets: 0 });
    const file = new File(['x'], 'tuba.pdf');

    fixture.debugElement.query(By.directive(FileUpload)).triggerEventHandler('onSelect', { files: [file] });
    expect(add).toHaveBeenCalledWith('/api/documents', [file]);

    finished.next('/api/sheets/1/documents');
    expect(api.inboxStats).toHaveBeenCalledTimes(1);
    finished.next('/api/documents');
    expect(api.inboxStats).toHaveBeenCalledTimes(2);
  });
});
