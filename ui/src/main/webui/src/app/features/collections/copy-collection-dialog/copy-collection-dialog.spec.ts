import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter, Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { MessageService } from '@openng/optimus-ui/api';
import { CollectionsApiService } from '../../../core/api';
import { TranslationService } from '../../../core/translation.service';
import { CopyCollectionDialog } from './copy-collection-dialog';

describe('CopyCollectionDialog', () => {
  let fixture: ComponentFixture<CopyCollectionDialog>;
  let dialog: any;
  let navigate: ReturnType<typeof vi.spyOn>;
  const api = { copy: vi.fn() };

  beforeEach(() => {
    api.copy.mockReset().mockReturnValue(of({ id: 'c2', name: 'Second evening' }));
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        MessageService,
        { provide: CollectionsApiService, useValue: api },
        { provide: TranslationService, useValue: { t: (k: string) => k, version: () => 0 } },
      ],
    });
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(CopyCollectionDialog);
    dialog = fixture.componentInstance;
    fixture.componentRef.setInput('collection', { id: 'c1', name: 'Gala', type: 'SETLIST', date: '2026-06-14' });
    fixture.componentRef.setInput('visible', true);
    fixture.detectChanges();
  });

  it('opens with the name, and without the date of the original', () => {
    expect(dialog.form.getRawValue()).toEqual({ name: 'Gala', date: null });
  });

  it('copies with the new name and date, and opens the copy', () => {
    dialog.form.setValue({ name: ' Second evening ', date: new Date(2027, 5, 20) });
    dialog.copy();
    expect(api.copy).toHaveBeenCalledWith('c1', { name: 'Second evening', date: '2027-06-20' });
    expect(navigate).toHaveBeenCalledWith(['/collections', 'c2']);
    expect(dialog.visible()).toBe(false);
  });

  it('needs a name, but no date', () => {
    dialog.form.setValue({ name: '  ', date: null });
    dialog.copy();
    expect(api.copy).not.toHaveBeenCalled();

    dialog.form.setValue({ name: 'Template', date: null });
    dialog.copy();
    expect(api.copy).toHaveBeenCalledWith('c1', { name: 'Template', date: undefined });
  });

  it('stays open when the server refuses, and starts afresh when opened again', () => {
    api.copy.mockReturnValue(throwError(() => new Error('400')));
    dialog.form.setValue({ name: 'Changed', date: null });
    dialog.copy();
    expect(dialog.visible()).toBe(true);
    expect(dialog.saving()).toBe(false);
    expect(navigate).not.toHaveBeenCalled();

    fixture.componentRef.setInput('visible', false);
    fixture.detectChanges();
    fixture.componentRef.setInput('visible', true);
    fixture.detectChanges();
    expect(dialog.form.getRawValue().name).toBe('Gala');
  });
});
