import { TestBed } from '@angular/core/testing';
import { ReactiveFormsModule } from '@angular/forms';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { of, throwError } from 'rxjs';

import { MessageService } from '@openng/optimus-ui/api';

import { SheetForm } from './sheet-form';
import { SheetsApiService, PersonsApiService, CollectionsApiService } from '../../core/api';
import { TranslationService } from '../../core/translation.service';
import { Person, SheetMusic } from '../../model/datamodels';

function makePerson(id: string, name: string): Person {
  return { id, name } as any;
}

function makeSheet(overrides: Partial<SheetMusic> = {}): SheetMusic {
  return { id: 's1' as any, title: 'Test', genre: 'MARCH', ...overrides } as any;
}

function paginatedOf<T>(data: T[]) {
  return of({ data, totalCount: data.length, page: 0, size: data.length });
}

describe('SheetForm', () => {
  let component: SheetForm;
  let personsApi: { find: ReturnType<typeof vi.fn>; create: ReturnType<typeof vi.fn> };
  let collectionsApi: { find: ReturnType<typeof vi.fn> };
  let sheetsApi: { create: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    personsApi = { find: vi.fn().mockReturnValue(paginatedOf([])), create: vi.fn() };
    collectionsApi = { find: vi.fn().mockReturnValue(paginatedOf([])) };
    sheetsApi = {
      create: vi.fn().mockReturnValue(of(makeSheet())),
      update: vi.fn().mockReturnValue(of(undefined)),
    };

    await TestBed.overrideComponent(SheetForm, {
      set: {
        imports: [ReactiveFormsModule],
        template: '<div></div>',
        providers: [],
      },
    })
      .configureTestingModule({
        imports: [SheetForm],
        providers: [
          provideNoopAnimations(),
          MessageService,
          { provide: SheetsApiService, useValue: sheetsApi },
          { provide: PersonsApiService, useValue: personsApi },
          { provide: CollectionsApiService, useValue: collectionsApi },
          {
            provide: TranslationService,
            useValue: { t: (k: string) => k, version: { subscribe: () => {} } },
          },
        ],
      })
      .compileComponents();

    const fixture = TestBed.createComponent(SheetForm);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  // ── isEdit ─────────────────────────────────────────────

  it('isEdit is false when no sheet is provided', () => {
    component.sheet = null;
    expect((component as any).isEdit).toBe(false);
  });

  it('isEdit is true when a sheet is provided', () => {
    component.sheet = makeSheet();
    expect((component as any).isEdit).toBe(true);
  });

  // ── patchFormValues ────────────────────────────────────

  it('patchFormValues fills title and genre', () => {
    const sheet = makeSheet({ title: 'Fanfare', genre: 'JAZZ', yearOfComposition: 1990 });
    (component as any).patchFormValues(sheet);
    expect(component.form.controls.title.value).toBe('Fanfare');
    expect(component.form.controls.genre.value).toBe('JAZZ');
    expect(component.form.controls.yearOfComposition.value).toBe(1990);
  });

  it('patchFormValues maps the composer person', () => {
    const sheet = makeSheet({ composer: makePerson('m1', 'Bach') });
    (component as any).patchFormValues(sheet);
    expect((component.form.controls.composer.value as Person).id).toBe('m1');
  });

  it('patchFormValues sets composer to null when no composer', () => {
    const sheet = makeSheet({ composer: undefined });
    (component as any).patchFormValues(sheet);
    expect(component.form.controls.composer.value).toBeNull();
  });

  // ── person search ────────────────────────────────────

  it('onPersonSearch asks the server for matching persons', () => {
    personsApi.find.mockReturnValue(paginatedOf([makePerson('m1', 'Brahms')]));

    component.onPersonSearch({ query: ' brah ' } as any);

    expect(personsApi.find).toHaveBeenCalledWith({ name: 'brah', size: 20 });
    expect((component as any).personSuggestions().map((m: Person) => m.name)).toEqual(['Brahms', 'brah']);
  });

  it('onPersonSearch offers to create a person nobody of that name matches', () => {
    personsApi.find.mockReturnValue(paginatedOf([makePerson('m1', 'Brahms')]));

    component.onPersonSearch({ query: 'Johann Brahm' } as any);

    expect((component as any).personSuggestions().at(-1)).toEqual({ name: 'Johann Brahm', create: true });
  });

  it('onPersonSearch offers no create entry for an exact match or an empty query', () => {
    personsApi.find.mockReturnValue(paginatedOf([makePerson('m1', 'Brahms')]));

    component.onPersonSearch({ query: 'brahms' } as any);
    expect((component as any).personSuggestions().some((p: any) => p.create)).toBe(false);

    component.onPersonSearch({ query: '' } as any);
    expect((component as any).personSuggestions().some((p: any) => p.create)).toBe(false);
  });

  // ── typed names (#455) ───────────────────────────────

  it('a typed name that was not chosen stays and makes the form invalid', () => {
    component.form.patchValue({ title: 'March' });
    component.form.controls.composer.setValue('Unknown Composer');

    expect(component.form.controls.composer.value).toBe('Unknown Composer');
    expect(component.form.controls.composer.hasError('personNotChosen')).toBe(true);
    expect(component.form.invalid).toBe(true);
  });

  it('an emptied field is valid and saves no composer', () => {
    component.form.patchValue({ title: 'March' });
    component.form.controls.composer.setValue('  ');

    expect(component.form.valid).toBe(true);
    component.submit();
    expect(sheetsApi.create.mock.calls[0][0].composer).toBeUndefined();
  });

  it('choosing the create entry creates the person and puts them in the field', () => {
    personsApi.create.mockReturnValue(of(makePerson('m9', 'Johann Brahm')));

    component.onPersonSelect({ value: { name: 'Johann Brahm', create: true } } as any, 'arranger');

    expect(personsApi.create).toHaveBeenCalledExactlyOnceWith({ name: 'Johann Brahm' });
    expect((component.form.controls.arranger.value as Person).id).toBe('m9');
    expect(component.form.controls.arranger.valid).toBe(true);
  });

  it('keeps the typed name when creating the person fails', () => {
    personsApi.create.mockReturnValue(throwError(() => new Error('offline')));

    component.onPersonSelect({ value: { name: 'Johann Brahm', create: true } } as any, 'composer');

    expect(component.form.controls.composer.value).toBe('Johann Brahm');
    expect(component.form.controls.composer.hasError('personNotChosen')).toBe(true);
  });

  it('choosing an existing person creates nobody', () => {
    component.onPersonSelect({ value: makePerson('m1', 'Brahms') } as any, 'composer');
    expect(personsApi.create).not.toHaveBeenCalled();
  });

  it('openPersonDialog starts the new person with the typed name', () => {
    component.form.controls.composer.setValue(' Johann Brahm ');

    component.openPersonDialog('composer');

    expect((component as any).personDialogName).toBe('Johann Brahm');
  });

  it('openPersonDialog starts empty when the field holds a chosen person', () => {
    component.form.controls.arranger.setValue(makePerson('m1', 'Brahms'));

    component.openPersonDialog('arranger');

    expect((component as any).personDialogName).toBe('');
  });

  // ── onPersonCreated ──────────────────────────────────

  it('onPersonCreated sets the composer when target is composer', () => {
    (component as any).personDialogTarget = 'composer';
    const newPerson = makePerson('m5', 'Schubert');

    component.onPersonCreated(newPerson);

    expect((component.form.controls.composer.value as Person).id).toBe('m5');
    expect((component as any).showPersonDialog).toBe(false);
  });

  it('onPersonCreated sets the arranger when target is arranger', () => {
    (component as any).personDialogTarget = 'arranger';
    const newPerson = makePerson('m6', 'Liszt');

    component.onPersonCreated(newPerson);

    expect((component.form.controls.arranger.value as Person).id).toBe('m6');
    expect(component.form.controls.composer.value).toBeNull();
    expect((component as any).showPersonDialog).toBe(false);
  });

  it('onPersonCreated closes the person dialog', () => {
    (component as any).showPersonDialog = true;
    component.onPersonCreated(makePerson('m7', 'Handel'));
    expect((component as any).showPersonDialog).toBe(false);
  });

  // ── openPersonDialog ─────────────────────────────────

  it('openPersonDialog sets target and shows dialog', () => {
    component.openPersonDialog('arranger');
    expect((component as any).personDialogTarget).toBe('arranger');
    expect((component as any).showPersonDialog).toBe(true);
  });
});
