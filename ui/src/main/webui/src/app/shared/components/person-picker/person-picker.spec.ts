import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { By } from '@angular/platform-browser';
import { AutoComplete } from '@openng/optimus-ui/autocomplete';
import { Observable, of, Subject, throwError } from 'rxjs';

import { chosenPerson, PersonPicker, PersonPickerValue } from './person-picker';
import { PersonsApiService } from '../../../core/api';
import { Person } from '../../../model/datamodels';

const person = (id: string, name: string) => ({ id, name }) as Person;
const page = (data: Person[]) => of({ data, totalCount: data.length });

@Component({
  imports: [ReactiveFormsModule, PersonPicker],
  template: `
    <app-person-picker
      inputId="person"
      [formControl]="control"
      [allowCreate]="allowCreate"
      [excludeIds]="excludeIds"
      [searchFn]="searchFn"
      [dropdown]="dropdown"
      (selected)="chosen.push($event)"
    />
  `,
})
class Host {
  readonly control = new FormControl<PersonPickerValue>(null, { validators: [chosenPerson] });
  allowCreate = false;
  excludeIds: string[] = [];
  dropdown = false;
  searchFn?: (query: string) => Observable<Person[]>;
  readonly chosen: Person[] = [];
}

describe('PersonPicker', () => {
  let personsApi: { find: ReturnType<typeof vi.fn>; create: ReturnType<typeof vi.fn> };

  function render(setup: Partial<Pick<Host, 'allowCreate' | 'excludeIds' | 'searchFn' | 'dropdown'>> = {}) {
    TestBed.configureTestingModule({ providers: [{ provide: PersonsApiService, useValue: personsApi }] });
    const fixture = TestBed.createComponent(Host);
    Object.assign(fixture.componentInstance, setup);
    fixture.detectChanges();
    const el = fixture.debugElement.query(By.directive(AutoComplete));
    const host = fixture.componentInstance;
    return {
      fixture,
      host,
      search: (query: string) => {
        el.triggerEventHandler('completeMethod', { query });
        fixture.detectChanges();
      },
      suggestions: () => (el.componentInstance as AutoComplete).suggestions as (Person & { create?: boolean })[],
      /** As the autocomplete does: the entry goes into the value, then onSelect fires. */
      choose: (option: unknown) => {
        el.triggerEventHandler('ngModelChange', option);
        el.triggerEventHandler('onSelect', { value: option });
        fixture.detectChanges();
      },
      type: (text: string) => el.triggerEventHandler('ngModelChange', text),
      leave: () => el.triggerEventHandler('onBlur', {}),
    };
  }

  beforeEach(() => {
    personsApi = { find: vi.fn(() => page([person('m1', 'Brahms')])), create: vi.fn() };
  });

  it('names the button that shows the suggestions', () => {
    const { fixture } = render({ dropdown: true });
    const button = (fixture.nativeElement as HTMLElement).querySelector('.p-autocomplete-dropdown');
    expect(button?.getAttribute('aria-label')).toBe('aria.showSuggestions');
  });

  it('searches the catalogue for the trimmed name', () => {
    const { search, suggestions, fixture } = render();
    search(' brah ');
    expect(personsApi.find).toHaveBeenCalledWith({ name: 'brah', size: 20 });
    expect(suggestions().map((p) => p.name)).toEqual(['Brahms']);
    expect(fixture.nativeElement.querySelector('#person')).not.toBeNull();
  });

  it('offers to create a person nobody of that name matches, only with allowCreate', () => {
    const plain = render();
    plain.search('Johann Brahm');
    expect(plain.suggestions().some((p) => p.create)).toBe(false);

    TestBed.resetTestingModule();
    const creating = render({ allowCreate: true });
    creating.search('Johann Brahm');
    expect(creating.suggestions().at(-1)).toEqual({ name: 'Johann Brahm', create: true });
    creating.search('brahms');
    expect(creating.suggestions().some((p) => p.create)).toBe(false);
    creating.search('');
    expect(creating.suggestions().some((p) => p.create)).toBe(false);
  });

  it('drops the answer to an older search', () => {
    const older = new Subject<unknown>();
    personsApi.find.mockReturnValueOnce(older).mockReturnValueOnce(page([person('m2', 'Johann Brahms')]));
    const { search, suggestions } = render();

    search('Johann Brahm');
    search('Johann Brahms');
    older.next({ data: [person('m3', 'Stale')], totalCount: 1 });

    expect(suggestions().map((p) => p.id)).toEqual(['m2']);
  });

  it('never offers excluded persons', () => {
    personsApi.find.mockReturnValue(page([person('m1', 'Brahms'), person('m2', 'Brahm')]));
    const { search, suggestions } = render({ excludeIds: ['m1'] });
    search('brahm');
    expect(suggestions().map((p) => p.id)).toEqual(['m2']);
  });

  it('uses searchFn instead of the catalogue search', () => {
    const searchFn = vi.fn(() => of([person('m7', 'Clara')]));
    const { search, suggestions } = render({ searchFn });
    search('cla');
    expect(searchFn).toHaveBeenCalledWith('cla');
    expect(personsApi.find).not.toHaveBeenCalled();
    expect(suggestions().map((p) => p.id)).toEqual(['m7']);
  });

  it('shows no suggestions when the search fails, and searches again afterwards', () => {
    personsApi.find.mockReturnValueOnce(throwError(() => new Error('offline')));
    const { search, suggestions } = render();
    search('brahms');
    expect(suggestions()).toEqual([]);
    search('brahms');
    expect(suggestions().map((p) => p.id)).toEqual(['m1']);
  });

  it('writes a chosen person to the control and reports it', () => {
    const { choose, host } = render();
    choose(person('m1', 'Brahms'));
    expect((host.control.value as Person).id).toBe('m1');
    expect(host.control.valid).toBe(true);
    expect(host.chosen.map((p) => p.id)).toEqual(['m1']);
    expect(personsApi.create).not.toHaveBeenCalled();
  });

  it('keeps typed text that was not chosen, which the validator rejects', () => {
    const { type, host } = render();
    type('Unknown Composer');
    expect(host.control.value).toBe('Unknown Composer');
    expect(host.control.hasError('personNotChosen')).toBe(true);
  });

  it('choosing the create entry creates the person and puts them in the control', () => {
    personsApi.create.mockReturnValue(of(person('m9', 'Johann Brahm')));
    const { choose, host } = render({ allowCreate: true });

    choose({ name: 'Johann Brahm', create: true });

    expect(personsApi.create).toHaveBeenCalledExactlyOnceWith({ name: 'Johann Brahm' });
    expect((host.control.value as Person).id).toBe('m9');
    expect(host.control.valid).toBe(true);
    expect(host.chosen.map((p) => p.id)).toEqual(['m9']);
  });

  it('keeps the typed name when creating the person fails', () => {
    personsApi.create.mockReturnValue(throwError(() => new Error('offline')));
    const { choose, host } = render({ allowCreate: true });

    choose({ name: 'Johann Brahm', create: true });

    expect(host.control.value).toBe('Johann Brahm');
    expect(host.control.hasError('personNotChosen')).toBe(true);
  });

  it('a second click on the create entry while saving creates nobody twice', () => {
    const reply = new Subject<Person>();
    personsApi.create.mockReturnValue(reply);
    const { search, suggestions, choose, host } = render({ allowCreate: true });
    search('Johann Brahm');
    const option = suggestions().at(-1);

    choose(option);
    choose(option);

    expect(personsApi.create).toHaveBeenCalledOnce();
    expect(suggestions().some((p) => p.create)).toBe(false);
    reply.next(person('m9', 'Johann Brahm'));
    expect((host.control.value as Person).id).toBe('m9');
  });

  it('a person chosen while the new one is being created stays', () => {
    const reply = new Subject<Person>();
    personsApi.create.mockReturnValue(reply);
    const { choose, host } = render({ allowCreate: true });

    choose({ name: 'Johann Brahm', create: true });
    host.control.setValue(person('m1', 'Brahms'));
    reply.next(person('m9', 'Johann Brahm'));

    expect((host.control.value as Person).id).toBe('m1');
  });

  it('leaving the field with the exact name of a listed person chooses them', () => {
    const { search, type, leave, host } = render({ allowCreate: true });
    search('brahms');
    type(' brahms ');

    leave();

    expect((host.control.value as Person).id).toBe('m1');
    expect(host.control.touched).toBe(true);
    expect(host.chosen.map((p) => p.id)).toEqual(['m1']);
  });

  it('leaving the field with a name nobody has keeps the text', () => {
    const { search, type, leave, host } = render({ allowCreate: true });
    search('brahm');
    type('Brahm');

    leave();

    expect(host.control.value).toBe('Brahm');
    expect(host.chosen).toEqual([]);
  });

  it('follows the control being disabled', () => {
    const { fixture, host } = render();
    host.control.disable();
    fixture.detectChanges();
    const autocomplete = fixture.debugElement.query(By.directive(AutoComplete)).componentInstance as AutoComplete;
    expect(autocomplete.$disabled()).toBe(true);
  });
});
