import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ReactiveFormsModule } from '@angular/forms';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { of } from 'rxjs';

import { MessageService } from '@openng/optimus-ui/api';

import { SheetForm } from './sheet-form';
import { SheetsApiService, CollectionsApiService } from '../../core/api';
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
  let fixture: ComponentFixture<SheetForm>;
  let collectionsApi: { find: ReturnType<typeof vi.fn> };
  let sheetsApi: { create: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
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
          { provide: CollectionsApiService, useValue: collectionsApi },
          {
            provide: TranslationService,
            useValue: { t: (k: string) => k, version: { subscribe: () => {} } },
          },
        ],
      })
      .compileComponents();

    fixture = TestBed.createComponent(SheetForm);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  // ── isEdit ─────────────────────────────────────────────

  it('isEdit is false when no sheet is provided', () => {
    fixture.componentRef.setInput('sheet', null);
    expect((component as any).isEdit).toBe(false);
  });

  it('isEdit is true when a sheet is provided', () => {
    fixture.componentRef.setInput('sheet', makeSheet());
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

  it('openPersonDialog starts the new person with the typed name', () => {
    component.form.controls.composer.setValue(' Johann Brahm ');

    component.openPersonDialog('composer');

    expect((component as any).personDialogName()).toBe('Johann Brahm');
  });

  it('openPersonDialog starts empty when the field holds a chosen person', () => {
    component.form.controls.arranger.setValue(makePerson('m1', 'Brahms'));

    component.openPersonDialog('arranger');

    expect((component as any).personDialogName()).toBe('');
  });

  // ── onPersonCreated ──────────────────────────────────

  it('onPersonCreated sets the composer when target is composer', () => {
    (component as any).personDialogTarget = 'composer';
    const newPerson = makePerson('m5', 'Schubert');

    component.onPersonCreated(newPerson);

    expect((component.form.controls.composer.value as Person).id).toBe('m5');
    expect((component as any).showPersonDialog()).toBe(false);
  });

  it('onPersonCreated sets the arranger when target is arranger', () => {
    (component as any).personDialogTarget = 'arranger';
    const newPerson = makePerson('m6', 'Liszt');

    component.onPersonCreated(newPerson);

    expect((component.form.controls.arranger.value as Person).id).toBe('m6');
    expect(component.form.controls.composer.value).toBeNull();
    expect((component as any).showPersonDialog()).toBe(false);
  });

  it('onPersonCreated closes the person dialog', () => {
    (component as any).showPersonDialog.set(true);
    component.onPersonCreated(makePerson('m7', 'Handel'));
    expect((component as any).showPersonDialog()).toBe(false);
  });

  // ── openPersonDialog ─────────────────────────────────

  it('openPersonDialog sets target and shows dialog', () => {
    component.openPersonDialog('arranger');
    expect((component as any).personDialogTarget).toBe('arranger');
    expect((component as any).showPersonDialog()).toBe(true);
  });
});
