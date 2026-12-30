import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AutoFocus } from '@openng/optimus-ui/autofocus';
import { Button } from '@openng/optimus-ui/button';

import { onlyFocusOnRequest } from './optimus-autofocus';

@Component({
  imports: [Button],
  template: `<p-button label="Plain" /><p-button label="Asked" [autofocus]="true" />`,
})
class Buttons {}

describe('onlyFocusOnRequest', () => {
  const original = AutoFocus.prototype.onAfterContentChecked;
  afterEach(() => (AutoFocus.prototype.onAfterContentChecked = original));

  function marked(): (string | undefined)[] {
    const fixture = TestBed.createComponent(Buttons);
    fixture.detectChanges();
    const buttons = (fixture.nativeElement as HTMLElement).querySelectorAll('button[autofocus]');
    return Array.from(buttons, (b) => b.textContent?.trim());
  }

  it('is still needed: Optimus marks buttons that did not ask for the focus', () => {
    expect(marked()).toEqual(['Plain', 'Asked']);
  });

  it('leaves the focus to the button that asks for it', () => {
    onlyFocusOnRequest();
    expect(marked()).toEqual(['Asked']);
  });
});
