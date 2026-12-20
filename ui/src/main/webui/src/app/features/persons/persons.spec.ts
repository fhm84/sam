import { ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Subject, of } from 'rxjs';

import { ConfirmationService, MessageService } from '@openng/optimus-ui/api';

import { Persons } from './persons';
import { PersonsApiService } from '../../core/api';
import { TranslationService } from '../../core/translation.service';
import { provideAuthStub } from '../../core/auth/auth.testing';
import { Person } from '../../model/datamodels';

const source: Person = { id: 'p1', name: 'J. Strauss' };
const target: Person = { id: 'p2', name: 'Johann Strauss' };

describe('Persons', () => {
  let personsApi: {
    find: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
    mergeInto: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    // The table's frozen action column observes its size; the test DOM has no ResizeObserver
    globalThis.ResizeObserver ??= class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
    personsApi = {
      find: vi.fn().mockReturnValue(of({ data: [source, target], totalCount: 2, page: 0, size: 2 })),
      delete: vi.fn().mockReturnValue(of(undefined)),
      mergeInto: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [Persons],
      providers: [
        provideNoopAnimations(),
        provideAuthStub(),
        MessageService,
        ConfirmationService,
        { provide: PersonsApiService, useValue: personsApi },
        {
          provide: TranslationService,
          useValue: { t: (k: string) => k, version: { subscribe: () => {} } },
        },
      ],
    }).compileComponents();
  });

  function mergeButton(): HTMLButtonElement | undefined {
    return Array.from(document.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('persons.merge.confirm'),
    );
  }

  // OnPush in a zoneless app: an HTTP error arriving later only redraws the button if
  // `merging` is a signal (a plain field left it disabled and spinning)
  it('re-enables the merge button after a failed merge', async () => {
    const reply = new Subject<Person>();
    personsApi.mergeInto.mockReturnValue(reply);
    const fixture = TestBed.createComponent(Persons);
    const component = fixture.componentInstance as any;
    fixture.detectChanges();

    component.openMerge(source);
    // In the app the autocomplete's change event marks the view; here the test does it
    component.mergeTarget = target;
    fixture.componentRef.injector.get(ChangeDetectorRef).markForCheck();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(mergeButton()?.disabled).toBe(false);

    mergeButton()!.click();
    fixture.detectChanges();
    expect(personsApi.mergeInto).toHaveBeenCalledWith('p1', 'p2');
    expect(mergeButton()?.disabled).toBe(true);

    reply.error(new Error('409'));
    fixture.detectChanges();
    await fixture.whenStable();

    expect(mergeButton()?.disabled).toBe(false);
    fixture.destroy();
  });

  it('closes the merge dialog and reloads after a successful merge', () => {
    personsApi.mergeInto.mockReturnValue(of(target));
    const fixture = TestBed.createComponent(Persons);
    const component = fixture.componentInstance as any;
    fixture.detectChanges();
    personsApi.find.mockClear();

    component.openMerge(source);
    component.mergeTarget = target;
    component.merge();

    expect(component.mergeSource()).toBeNull();
    expect(component.merging()).toBe(false);
    expect(personsApi.find).toHaveBeenCalled();
    fixture.destroy();
  });

  // Cancel doesn't stop the request: its late answer belongs to the dialog it started in
  it('leaves the next merge dialog alone when a cancelled merge finishes late', () => {
    const third: Person = { id: 'p3', name: 'Eduard Strauss' };
    const reply = new Subject<Person>();
    personsApi.mergeInto.mockReturnValue(reply);
    const messages = TestBed.inject(MessageService);
    const toast = vi.spyOn(messages, 'add');
    const fixture = TestBed.createComponent(Persons);
    const component = fixture.componentInstance as any;
    fixture.detectChanges();

    component.openMerge(source);
    component.mergeTarget = target;
    component.merge();
    component.closeMerge();

    component.openMerge(third);
    expect(component.merging()).toBe(false);
    personsApi.find.mockClear();

    reply.next(target);
    reply.complete();

    expect(component.mergeSource()).toBe(third);
    expect(component.merging()).toBe(false);
    // The first merge still happened: it is reported and the list reloads
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success' }));
    expect(personsApi.find).toHaveBeenCalled();
    fixture.destroy();
  });
});
