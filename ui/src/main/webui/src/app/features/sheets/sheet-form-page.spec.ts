import { Component, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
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
  readonly sheetId = input.required<string>();
  readonly dropZone = input(false);
}

// The page's toolbar and the form itself each have a Save button; both read the form's state
describe('SheetFormPage', () => {
  async function render(id: string | null, sheet?: Partial<SheetMusic>) {
    const created = new Subject<Person>();
    const saved = new Subject<SheetMusic>();
    const create = vi.fn(() => saved);
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        MessageService,
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap(id ? { id } : {}) } } },
        { provide: SheetsApiService, useValue: { load: () => of(sheet), create, update: () => saved } },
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
    const element = fixture.nativeElement as HTMLElement;
    const title = element.querySelector<HTMLInputElement>('#sheet-title')!;
    const clickSave = async (which: number) => {
      [...element.querySelectorAll('button')].filter((b) => b.textContent?.includes('sheets.save'))[which].click();
      await fixture.whenStable();
    };
    return { fixture, form, saveButtons, created, saved, create, element, title, clickSave };
  }

  it.each([0, 1])('says that the title is missing when saving without one (Save button %i)', async (which) => {
    const { fixture, form, create, element, title, clickSave } = await render(null);
    const message = () => element.querySelector('#sheet-title-missing');
    expect(title.getAttribute('aria-required')).toBe('true');
    expect(message()).toBeNull();

    title.blur();
    await clickSave(which);
    expect(message()?.textContent).toBe('sheets.form.titleMissing');
    expect(title.getAttribute('aria-describedby')).toBe('sheet-title-missing');
    expect(document.activeElement).toBe(title);

    // The server refuses a title of spaces
    form.form.controls.title.setValue('  ');
    await fixture.whenStable();
    expect(message()).not.toBeNull();
    expect(create).not.toHaveBeenCalled();

    form.form.controls.title.setValue('March');
    await fixture.whenStable();
    expect(message()).toBeNull();
    await clickSave(which);
    expect(create).toHaveBeenCalledOnce();
  });

  it('puts the cursor into the composer when that one keeps the sheet from being saved', async () => {
    const { fixture, form, create, element, clickSave } = await render(null);
    form.form.patchValue({ title: 'March', composer: 'Nobody' });
    await fixture.whenStable();
    await clickSave(0);
    expect(document.activeElement).toBe(element.querySelector('#sheet-composer'));
    expect(element.textContent).toContain('sheets.form.personNotChosen');
    expect(create).not.toHaveBeenCalled();
  });

  it('has unsaved changes once a field differs from the sheet, until it is saved', async () => {
    const sheet = { id: 's1', title: 'March', composer: { id: 'p1', name: 'Brahm' }, duration: 'PT3M30S' as never };
    const { fixture, form, saved } = await render('s1', sheet);
    const page = fixture.componentInstance;
    expect(page.hasUnsavedChanges()).toBe(false);
    // The picker hands over the whole person, and an emptied field may be null
    form.form.patchValue({ composer: { id: 'p1', name: 'Brahm', nationality: 'DE' } as Person, subtitle: null as never });
    expect(page.hasUnsavedChanges()).toBe(false);
    form.form.controls.composer.setValue({ id: 'p2', name: 'Bach' } as Person);
    expect(page.hasUnsavedChanges()).toBe(true);

    form.submit();
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    saved.next({ id: 's1' } as SheetMusic);
    expect(page.hasUnsavedChanges()).toBe(false);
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
    const { fixture, form, created, create, clickSave } = await render(null);
    form.form.controls.title.setValue('March');
    const picker = fixture.debugElement.query(By.directive(PersonPicker)).query(By.directive(AutoComplete));
    const entry = { name: 'Johann Brahm', create: true };
    picker.triggerEventHandler('ngModelChange', entry);
    picker.triggerEventHandler('onSelect', { value: entry });
    await clickSave(0);
    expect(create).not.toHaveBeenCalled();

    created.next({ id: 'p1', name: 'Johann Brahm' } as Person);
    await clickSave(0);
    expect(create).toHaveBeenCalledOnce();
  });

  it('shows the usual fields first, and the others once their group is opened', async () => {
    const { fixture, element } = await render(null);
    const has = (id: string) => element.querySelector('#' + id) !== null;
    const group = (name: string) => element.querySelector<HTMLButtonElement>(`[data-testid=sheet-group-${name}]`)!;
    expect(['sheet-title', 'sheet-composer', 'sheet-genre', 'sheet-publisher', 'sheet-collection'].every(has)).toBe(true);
    expect(['sheet-subtitle', 'sheet-gema', 'sheet-notes'].some(has)).toBe(false);
    expect(group('rights').getAttribute('aria-expanded')).toBe('false');

    group('rights').click();
    await fixture.whenStable();
    expect(has('sheet-gema')).toBe(true);
    expect(has('sheet-notes')).toBe(false);
    expect(group('rights').getAttribute('aria-expanded')).toBe('true');
  });

  it('opens the groups that have content, and saves what a closed one holds', async () => {
    const sheet = { id: 's1', title: 'March', duration: 'PT45S' as never, tags: [], additionalNotes: 'Folder 3' };
    const { fixture, form, element } = await render('s1', sheet);
    const open = () =>
      ['edition', 'rights', 'notes'].filter(
        (name) => element.querySelector(`[data-testid=sheet-group-${name}]`)!.getAttribute('aria-expanded') === 'true',
      );
    expect(open()).toEqual(['edition', 'notes']);

    element.querySelector<HTMLButtonElement>('[data-testid=sheet-group-notes]')!.click();
    await fixture.whenStable();
    expect(open()).toEqual(['edition']);
    const update = vi.spyOn(TestBed.inject(SheetsApiService), 'update');
    form.submit();
    expect(update.mock.calls[0][1].additionalNotes).toBe('Folder 3');
  });

  it('offers documents only for a sheet that exists', async () => {
    const { element } = await render(null);
    expect(element.querySelector('app-sheet-documents')).toBeNull();

    TestBed.resetTestingModule();
    const edit = await render('s1', { id: 's1', title: 'March' });
    expect(edit.element.querySelector('app-sheet-documents')).not.toBeNull();
  });

  it('starts a new sheet in the title field, but not an existing one', async () => {
    const { title } = await render(null);
    expect(document.activeElement).toBe(title);

    TestBed.resetTestingModule();
    const edit = await render('s1', { id: 's1', title: 'March' });
    expect(document.activeElement).not.toBe(edit.title);
  });
});
