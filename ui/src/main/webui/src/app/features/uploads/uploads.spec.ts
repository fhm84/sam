import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { of } from 'rxjs';

import { ConfirmationService, MessageService } from '@openng/optimus-ui/api';

import { Uploads } from './uploads';
import { DocumentsApiService } from '../../core/api/documents-api.service';
import { TranslationService } from '../../core/translation.service';

const MARCH = { id: 'sheet-1', title: 'March' };
const FLUTE_PART = { id: 'part-1', instrument: { id: 'flute', name: 'Flute' } };

describe('Uploads', () => {
  let component: any;
  let documentsApi: Record<string, ReturnType<typeof vi.fn>>;

  beforeEach(async () => {
    documentsApi = {
      forTopLevel: vi.fn(() => '/api/documents'),
      forSheets: vi.fn((id: string) => `/api/sheets/${id}/documents`),
      forInstrumentations: vi.fn((id: string, part: string) => `/api/sheets/${id}/instrumentations/${part}/documents`),
      listUnlinked: vi.fn(() => of({ data: [], totalCount: 0 })),
      upload: vi.fn(() => of({ type: 'complete' })),
    };
    await TestBed.overrideComponent(Uploads, {
      set: { imports: [], template: '<div></div>', providers: [ConfirmationService] },
    })
      .configureTestingModule({
        imports: [Uploads],
        providers: [
          MessageService,
          { provide: DocumentsApiService, useValue: documentsApi },
          { provide: Router, useValue: { navigate: vi.fn() } },
          { provide: TranslationService, useValue: { t: (k: string) => k } },
        ],
      })
      .compileComponents();

    const fixture = TestBed.createComponent(Uploads);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('opens the sheet dialog for the upload target or to link a document', () => {
    component.openUploadPicker();
    expect(component.targetDialogMode()).toBe('upload');
    expect(component.targetDialogOpen()).toBe(true);

    const doc = { id: 'doc-1' };
    component.openAssignPicker(doc);
    expect(component.targetDialogMode()).toBe('assign');
    expect(component.assignDoc()).toBe(doc);
  });

  it('uploads to the chosen part with the chosen type, and to the sheet itself without a part', () => {
    const file = new File(['%PDF'], 'part.pdf', { type: 'application/pdf' });
    component.onTargetChosen({ sheet: MARCH, instr: FLUTE_PART, type: 'SCORE' });
    expect(component.uploadTargetLabel()).toBe('March › Flute');
    component.onSelect({ files: [file] });
    expect(documentsApi['upload']).toHaveBeenLastCalledWith('/api/sheets/sheet-1/instrumentations/part-1/documents', file, 'SCORE');

    component.onTargetChosen({ sheet: MARCH, instr: null, type: null });
    component.onSelect({ files: [file] });
    expect(documentsApi['upload']).toHaveBeenLastCalledWith('/api/sheets/sheet-1/documents', file, 'UNSPECIFIED');

    component.clearUploadTarget();
    component.onSelect({ files: [file] });
    expect(documentsApi['upload']).toHaveBeenLastCalledWith('/api/documents', file, undefined);
  });
});
