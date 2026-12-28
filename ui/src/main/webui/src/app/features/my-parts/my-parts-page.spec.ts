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
import { Attachment, Instrumentation } from '../../model/datamodels';
import { DocumentPreviewDialog } from '../../shared/components/document-preview-dialog/document-preview-dialog';

describe('MyPartsPage', () => {
  async function render(...myInstrumentations: Partial<Instrumentation>[]) {
    const sheet = { id: 's1', title: 'March', myInstrumentations };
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
    return fixture;
  }

  it('shows a part in the preview dialog', async () => {
    const attachments = [{ id: 'd1', displayName: 'horn.pdf', mimeType: 'application/pdf' }] as Attachment[];
    const fixture = await render({ id: 'p1', instrument: { name: 'Horn' }, attachments });
    const dialog = fixture.debugElement.query(By.directive(DocumentPreviewDialog)).componentInstance as DocumentPreviewDialog;
    expect(dialog.doc()).toBeNull();

    fixture.nativeElement.querySelector('[data-testid="btn-part-preview-p1"] button').click();
    await fixture.whenStable();
    expect(dialog.doc()).toMatchObject({ id: 'd1', filename: 'horn.pdf' });
    fixture.destroy();
  });

  it('says where the printed copy of a part is, or that it is lost', async () => {
    const instrument = { name: 'Horn' };
    const fixture = await render(
      { id: 'p1', instrument, physicalLocation: 'Cabinet A / Shelf 3', physicalCondition: 'WORN' },
      { id: 'p2', instrument, physicalLocation: 'Cabinet A / Shelf 4', physicalCondition: 'LOST' },
      { id: 'p3', instrument },
    );
    const text = (id: string) => fixture.nativeElement.querySelector(`[data-testid="${id}"]`)?.textContent.trim();

    expect(text('part-location-p1')).toMatch(/Cabinet A \/ Shelf 3$/);
    expect(text('part-lost-p1')).toBeUndefined();
    // Nobody should look for a lost copy where it used to be
    expect(text('part-lost-p2')).toBe('myParts.printedCopyLost');
    expect(text('part-location-p2')).toBeUndefined();
    expect(text('part-location-p3')).toBeUndefined();
    expect(text('part-lost-p3')).toBeUndefined();
    fixture.destroy();
  });
});
