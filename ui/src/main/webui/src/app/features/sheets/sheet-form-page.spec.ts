import { Component, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { MessageService } from '@openng/optimus-ui/api';
import { AutoComplete } from '@openng/optimus-ui/autocomplete';
import { of, Subject } from 'rxjs';

import { SheetForm } from './sheet-form';
import { SheetFormPage } from './sheet-form-page';
import { SheetDocuments } from './sheet-documents/sheet-documents';
import { CollectionsApiService, PersonsApiService, SheetsApiService } from '../../core/api';
import { TranslationService } from '../../core/translation.service';
import { Person, SheetMusic } from '../../model/datamodels';
import { PersonPicker } from '../../shared/components/person-picker/person-picker';

@Component({ selector: 'app-sheet-documents', template: '' })
class SheetDocumentsStub {
  readonly sheetId = input<string | null>(null);
  readonly dropZone = input(false);
}

// The page's toolbar and the form itself each have a Save button; both read the form's state
describe('SheetFormPage', () => {
  async function render(id: string | null, sheet?: Partial<SheetMusic>) {
    const created = new Subject<Person>();
    const saved = new Subject<SheetMusic>();
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        MessageService,
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap(id ? { id } : {}) } } },
        { provide: SheetsApiService, useValue: { load: () => of(sheet), create: () => saved, update: () => saved } },
        { provide: CollectionsApiService, useValue: { find: () => of({ data: [] }) } },
        { provide: PersonsApiService, useValue: { find: () => of({ data: [] }), create: () => created } },
        { provide: TranslationService, useValue: { t: (k: string) => k } },
      ],
    }).overrideComponent(SheetFormPage, {
      remove: { imports: [SheetDocuments] },
      add: { imports: [SheetDocumentsStub] },
    });
    const fixture = TestBed.createComponent(SheetFormPage);
    await fixture.whenStable();
    const saveButtons = () =>
      [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')]
        .filter((b) => b.textContent?.includes('sheets.save'))
        .map((b) => (b.disabled ? 'disabled' : 'enabled'));
    const form = fixture.debugElement.query(By.directive(SheetForm)).componentInstance as SheetForm;
    return { fixture, form, saveButtons, created, saved };
  }

  it('offers Save in the toolbar only once the form is valid', async () => {
    const { fixture, form, saveButtons } = await render(null);
    expect(saveButtons()).toEqual(['disabled', 'disabled']);

    form.form.controls.title.setValue('March');
    await fixture.whenStable();
    expect(saveButtons()).toEqual(['enabled', 'enabled']);
  });

  it('makes both Save buttons usable again when saving fails', async () => {
    const { fixture, form, saveButtons, saved } = await render('s1', { id: 's1', title: 'March' });
    expect(saveButtons()).toEqual(['enabled', 'enabled']);

    form.submit();
    await fixture.whenStable();
    expect(saveButtons()).toEqual(['disabled', 'disabled']);

    saved.error(new Error('500'));
    await fixture.whenStable();
    expect(saveButtons()).toEqual(['enabled', 'enabled']);
  });

  it('allows saving once the composer created from the field has arrived', async () => {
    const { fixture, form, saveButtons, created } = await render(null);
    form.form.controls.title.setValue('March');
    const picker = fixture.debugElement.query(By.directive(PersonPicker)).query(By.directive(AutoComplete));
    const entry = { name: 'Johann Brahm', create: true };
    picker.triggerEventHandler('ngModelChange', entry);
    picker.triggerEventHandler('onSelect', { value: entry });
    await fixture.whenStable();
    expect(saveButtons()).toEqual(['disabled', 'disabled']);

    created.next({ id: 'p1', name: 'Johann Brahm' } as Person);
    await fixture.whenStable();
    expect(saveButtons()).toEqual(['enabled', 'enabled']);
  });
});
