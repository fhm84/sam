import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ReactiveFormsModule } from '@angular/forms';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { of } from 'rxjs';

import { CollectionForm } from './collection-form';
import { provideAuthStub } from '../../core/auth/auth.testing';
import { CollectionsApiService } from '../../core/api';
import { TranslationService } from '../../core/translation.service';
import { SheetCollection } from '../../model/datamodels';

function makeCollection(overrides: Partial<SheetCollection> = {}): SheetCollection {
  return { id: '1' as any, name: 'My Folder', type: 'FOLDER', description: 'desc', ...overrides };
}

describe('CollectionForm', () => {
  let component: CollectionForm;
  let fixture: ComponentFixture<CollectionForm>;
  let collectionsApi: { create: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    collectionsApi = {
      create: vi.fn().mockReturnValue(of({ id: '99' })),
      update: vi.fn().mockReturnValue(of(undefined)),
    };

    await TestBed.overrideComponent(CollectionForm, {
      set: {
        imports: [ReactiveFormsModule],
        template: '<div></div>',
        providers: [],
      },
    })
      .configureTestingModule({
        imports: [CollectionForm],
        providers: [
          provideNoopAnimations(),
          provideAuthStub(),
          provideHttpClient(),
          provideHttpClientTesting(),
          { provide: CollectionsApiService, useValue: collectionsApi },
          {
            provide: TranslationService,
            useValue: { t: (k: string) => k, version: Object.assign(() => 0, { subscribe: () => {} }) },
          },
        ],
      })
      .compileComponents();

    fixture = TestBed.createComponent(CollectionForm);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  // ── isEdit ─────────────────────────────────────────────

  it('isEdit is false when no collection is passed', () => {
    fixture.componentRef.setInput('collection', null);
    expect((component as any).isEdit).toBe(false);
  });

  it('isEdit is true when a collection is passed', () => {
    fixture.componentRef.setInput('collection', makeCollection());
    expect((component as any).isEdit).toBe(true);
  });

  // ── start time ─────────────────────────────────────────

  it('saves the start time, venue and changeover of a setlist, and drops them for another type', () => {
    fixture.componentRef.setInput('collection', makeCollection({ type: 'SETLIST', startTime: '19:30:00', venue: 'Town hall', changeover: 'PT1M30S' as never }));
    fixture.detectChanges();
    component.buildSaveRequest();
    expect(collectionsApi.update).toHaveBeenLastCalledWith('1', expect.objectContaining({ startTime: '19:30', venue: 'Town hall', changeover: 'PT90S' }));

    component.form.controls.type.setValue('FOLDER');
    expect(component.form.controls.startTime.value).toBeNull();
    expect(component.form.controls.venue.value).toBe('');
    expect(component.form.controls.changeoverSeconds.value).toBeNull();
  });

  // ── isSetlist ──────────────────────────────────────────

  it('isSetlist is false when type is FOLDER', () => {
    component.form.controls.type.setValue('FOLDER');
    expect((component as any).isSetlist).toBe(false);
  });

  it('isSetlist is true when type is SETLIST', () => {
    component.form.controls.type.setValue('SETLIST');
    expect((component as any).isSetlist).toBe(true);
  });

  it('isSetlist is false when type is null', () => {
    component.form.controls.type.setValue(null);
    expect((component as any).isSetlist).toBe(false);
  });

  // ── patchFormValues ────────────────────────────────────

  it('patchFormValues populates form fields from collection', () => {
    const col = makeCollection({
      name: 'Spring Concert',
      description: 'Annual event',
      type: 'SETLIST',
      date: '2024-05-01' as any,
    });
    (component as any).patchFormValues(col);
    expect(component.form.controls.name.value).toBe('Spring Concert');
    expect(component.form.controls.description.value).toBe('Annual event');
    expect(component.form.controls.type.value).toBe('SETLIST');
    expect(component.form.controls.date.value).toBeInstanceOf(Date);
  });

  it('patchFormValues sets date to null when collection has no date', () => {
    const col = makeCollection({ date: undefined });
    (component as any).patchFormValues(col);
    expect(component.form.controls.date.value).toBeNull();
  });

  it('patchFormValues sets description to empty string when absent', () => {
    const col = makeCollection({ description: undefined });
    (component as any).patchFormValues(col);
    expect(component.form.controls.description.value).toBe('');
  });

  // ── type → date reactive clearing ─────────────────────

  it('clears date when type changes away from SETLIST', async () => {
    // set up as a SETLIST with a date
    component.form.controls.type.setValue('SETLIST');
    component.form.controls.date.setValue(new Date('2024-06-01'));

    // switch to FOLDER — subscription in ngOnInit should clear the date
    component.form.controls.type.setValue('FOLDER');

    expect(component.form.controls.date.value).toBeNull();
  });

  it('does not clear date when type is set to SETLIST', () => {
    component.form.controls.type.setValue('SETLIST');
    component.form.controls.date.setValue(new Date('2024-06-01'));
    component.form.controls.type.setValue('SETLIST');
    expect(component.form.controls.date.value).not.toBeNull();
  });

  // ── buildSaveRequest — date serialization ──────────────

  it('buildSaveRequest passes date as yyyy-MM-dd string, not a Date object', () => {
    component.form.patchValue({
      name: 'My Setlist',
      type: 'SETLIST',
      date: new Date(2026, 3, 29),
    });

    (component as any).buildSaveRequest().subscribe();

    const payload = collectionsApi.create.mock.calls[0][0];
    expect(typeof payload.date).toBe('string');
    expect(payload.date).toBe('2026-04-29');
  });

  it('buildSaveRequest omits date from payload when date is null', () => {
    component.form.patchValue({ name: 'My Folder', type: 'FOLDER', date: null });

    (component as any).buildSaveRequest().subscribe();

    const payload = collectionsApi.create.mock.calls[0][0];
    expect(payload.date).toBeUndefined();
  });

  // ── release ────────────────────────────────────────────

  it('starts a new collection not released, offering only "not released" and draft', () => {
    expect(component.form.controls.visibility.value).toBe('ADMINS_ONLY');
    expect((component as any).visibilityOptions().map((o: { value: string }) => o.value)).toEqual([
      'ADMINS_ONLY',
      'PRIVATE',
    ]);
  });

  it("keeps a released collection's visibility and ensemble: they change only by withdrawing the release", () => {
    fixture.componentRef.setInput('collection', makeCollection({ visibility: 'WHOLE_ENSEMBLE', ensembleId: 'ens-1' as any }));
    component.patchFormValues(component.collection()!);

    expect(component.form.controls.visibility.disabled).toBe(true);
    expect(component.form.controls.ensembleId.disabled).toBe(true);
    expect((component as any).visibilityOptions().map((o: { value: string }) => o.value)).toEqual(['WHOLE_ENSEMBLE']);

    component.buildSaveRequest().subscribe();
    expect(collectionsApi.update).toHaveBeenCalledWith(
      '1',
      expect.objectContaining({ visibility: 'WHOLE_ENSEMBLE', ensembleId: 'ens-1' }),
    );
  });

  it('enables visibility and ensemble again for a collection that is not released', () => {
    component.patchFormValues(makeCollection({ visibility: 'WHOLE_ENSEMBLE', ensembleId: 'ens-1' as any }));
    component.patchFormValues(makeCollection({ visibility: 'ADMINS_ONLY' }));

    expect(component.form.controls.visibility.enabled).toBe(true);
    expect(component.form.controls.ensembleId.enabled).toBe(true);
  });

  // ── visibility window ──────────────────────────────────

  it('sends the visibility window as LocalDate strings', () => {
    component.form.patchValue({ name: 'Concert', visibleFrom: new Date(2026, 11, 1), visibleUntil: new Date(2026, 11, 20) });

    component.buildSaveRequest().subscribe();

    expect(collectionsApi.create).toHaveBeenCalledWith(
      expect.objectContaining({ visibleFrom: '2026-12-01', visibleUntil: '2026-12-20' }),
    );
  });

  it('is invalid when the window ends before it starts, valid for a single day', () => {
    component.form.patchValue({ name: 'Concert', visibleFrom: new Date(2026, 11, 20), visibleUntil: new Date(2026, 11, 1) });
    expect(component.form.hasError('windowOrder')).toBe(true);

    component.form.patchValue({ visibleUntil: new Date(2026, 11, 20) });
    expect(component.form.hasError('windowOrder')).toBe(false);
  });
});
