import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { Observable, Subject } from 'rxjs';

import { BaseForm } from './base-form';

interface Item {
  name: string;
}

@Component({
  selector: 'app-item-form',
  template: `<button [disabled]="form.invalid || saving()">{{ form.controls.name.value }}</button>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class ItemForm extends BaseForm<Item> {
  readonly item = input<Item | null>(null);
  readonly form = new FormGroup({
    name: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
  });
  readonly reply = new Subject<void>();

  getEntity = () => this.item();
  patchFormValues(item: Item): void {
    this.form.patchValue(item);
  }
  buildSaveRequest(): Observable<void> {
    return this.reply;
  }
}

// Nothing here marks the view by hand: in the app a late reply or a value set in a callback has no
// template event behind it either, and an OnPush view then keeps showing the old state.
describe('BaseForm in an OnPush component', () => {
  async function render(item: Item | null) {
    const fixture = TestBed.createComponent(ItemForm);
    fixture.componentRef.setInput('item', item);
    await fixture.whenStable();
    const button = (fixture.nativeElement as HTMLElement).querySelector('button')!;
    return { fixture, form: fixture.componentInstance, button };
  }

  it('knows whether there is something to save', async () => {
    const { form } = await render({ name: 'Oboe' });
    expect(form.hasUnsavedChanges()).toBe(false);
    form.form.controls.name.setValue('Tuba');
    expect(form.hasUnsavedChanges()).toBe(true);
    form.form.controls.name.setValue('Oboe');
    expect(form.hasUnsavedChanges()).toBe(false);

    form.form.controls.name.setValue('Tuba');
    form.submit();
    expect(form.hasUnsavedChanges()).toBe(true);
    form.reply.next();
    expect(form.hasUnsavedChanges()).toBe(false);
  });

  it('makes Save usable again when saving fails', async () => {
    const { fixture, form, button } = await render({ name: 'Oboe' });
    expect(button.disabled).toBe(false);

    form.submit();
    await fixture.whenStable();
    expect(button.disabled).toBe(true);

    form.reply.error(new Error('500'));
    await fixture.whenStable();
    expect(button.disabled).toBe(false);
  });

  it('shows a value set in a callback, and that the form is valid now', async () => {
    const { fixture, form, button } = await render(null);
    expect(button.disabled).toBe(true);

    form.form.controls.name.setValue('Fagott');
    await fixture.whenStable();

    expect(button.textContent).toBe('Fagott');
    expect(button.disabled).toBe(false);
  });
});
