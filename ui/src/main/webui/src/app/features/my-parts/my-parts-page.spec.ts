import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { NEVER, of } from 'rxjs';

import { MyPartsPage } from './my-parts-page';
import { DocumentsApiService } from '../../core/api/documents-api.service';
import { MyPartsApiService } from '../../core/api/my-parts-api.service';
import { DocumentPreviewService } from '../../core/document-preview.service';
import { TranslationService } from '../../core/translation.service';
import { DocumentPreviewDialog } from '../../shared/components/document-preview-dialog/document-preview-dialog';

describe('MyPartsPage', () => {
  it('shows a part in the preview dialog', async () => {
    const attachments = [{ id: 'd1', displayName: 'horn.pdf', mimeType: 'application/pdf' }];
    const sheet = { id: 's1', title: 'March', myInstrumentations: [{ id: 'p1', instrument: { name: 'Horn' }, attachments }] };
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        { provide: MyPartsApiService, useValue: { find: () => of({ data: [sheet], totalCount: 1 }) } },
        { provide: DocumentsApiService, useValue: {} },
        { provide: DocumentPreviewService, useValue: { load: () => NEVER } },
        { provide: TranslationService, useValue: { t: (k: string) => k } },
      ],
    });
    const fixture = TestBed.createComponent(MyPartsPage);
    await fixture.whenStable();
    const dialog = fixture.debugElement.query(By.directive(DocumentPreviewDialog)).componentInstance as DocumentPreviewDialog;
    expect(dialog.doc()).toBeNull();

    fixture.nativeElement.querySelector('[data-testid="btn-part-preview-p1"] button').click();
    await fixture.whenStable();
    expect(dialog.doc()).toMatchObject({ id: 'd1', filename: 'horn.pdf' });
    fixture.destroy();
  });
});
