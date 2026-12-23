import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { provideNoopAnimations } from '@angular/platform-browser/animations';

import { AutoComplete } from '@openng/optimus-ui/autocomplete';

import { EnterAddsEntry } from './enter-adds-entry';

@Component({
  imports: [AutoComplete, EnterAddsEntry, FormsModule],
  template: `<p-autocomplete appEnterAddsEntry [multiple]="true" [typeahead]="false" [(ngModel)]="tags" />`,
})
class Host {
  readonly tags = signal(['Marsch']);
}

describe('EnterAddsEntry', () => {
  let fixture: ComponentFixture<Host>;
  let element: HTMLElement;

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [provideNoopAnimations()] });
    fixture = TestBed.createComponent(Host);
    element = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
  });

  /** Presses a key; the browser submits the form on Enter unless a handler prevents it. */
  async function press(key: string, target: Element): Promise<{ prevented: boolean }> {
    const event = new KeyboardEvent('keydown', { key, code: key, bubbles: true, cancelable: true });
    target.dispatchEvent(event);
    await fixture.whenStable();
    return { prevented: event.defaultPrevented };
  }

  it('adds the typed entry without submitting the form', async () => {
    const input = element.querySelector('input')!;
    input.value = 'Polka';

    expect(await press('Enter', input)).toEqual({ prevented: true });
    expect(fixture.componentInstance.tags()).toEqual(['Marsch', 'Polka']);
  });

  it('removes an entry without submitting the form', async () => {
    expect(await press('Enter', element.querySelector('.p-chip [role="button"]')!)).toEqual({ prevented: true });
    expect(fixture.componentInstance.tags()).toEqual([]);
  });

  it('leaves other keys alone', async () => {
    expect(await press('a', element.querySelector('input')!)).toEqual({ prevented: false });
  });
});
