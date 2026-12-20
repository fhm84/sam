import { TestBed } from '@angular/core/testing';

import { PersonForm } from './person-form';
import { PersonsApiService } from '../../../core/api';
import { TranslationService } from '../../../core/translation.service';

describe('PersonForm', () => {
  async function create(initialName?: string): Promise<PersonForm> {
    await TestBed.overrideComponent(PersonForm, { set: { imports: [], template: '<div></div>' } })
      .configureTestingModule({
        imports: [PersonForm],
        providers: [
          { provide: PersonsApiService, useValue: { credits: () => ({ pipe: () => ({ subscribe: () => {} }) }) } },
          { provide: TranslationService, useValue: { t: (k: string) => k } },
        ],
      })
      .compileComponents();
    const fixture = TestBed.createComponent(PersonForm);
    fixture.componentRef.setInput('person', null);
    if (initialName !== undefined) fixture.componentRef.setInput('initialName', initialName);
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  it('starts a new person with the name typed elsewhere', async () => {
    const form = await create('Johann Brahm');

    expect(form.form.controls.name.value).toBe('Johann Brahm');
    expect(form.form.valid).toBe(true);
  });

  it('starts empty without one', async () => {
    const form = await create();

    expect(form.form.controls.name.value).toBe('');
    expect(form.form.valid).toBe(false);
  });
});
