import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';

import { Dialog } from '@openng/optimus-ui/dialog';

import { EscapeWhenClosable } from './escape-when-closable';

@Component({
  imports: [Dialog, EscapeWhenClosable],
  template: `<p-dialog appEscapeWhenClosable header="Dialog" [modal]="true" [(visible)]="visible" [closable]="closable()" />`,
})
class Host {
  readonly visible = signal(false);
  readonly closable = signal(true);
}

describe('EscapeWhenClosable', () => {
  let fixture: ComponentFixture<Host>;
  let host: Host;

  async function open(closable: boolean): Promise<void> {
    host.closable.set(closable);
    host.visible.set(true);
    await fixture.whenStable();
  }

  async function pressEscape(): Promise<void> {
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
    await fixture.whenStable();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideNoopAnimations()] });
    fixture = TestBed.createComponent(Host);
    host = fixture.componentInstance;
  });

  it('closes a dialog that became closable after it opened', async () => {
    await open(false);
    await pressEscape();
    expect(host.visible()).toBe(true);

    host.closable.set(true);
    await fixture.whenStable();
    await pressEscape();
    expect(host.visible()).toBe(false);
  });

  it('keeps a dialog open that is not closable for now', async () => {
    await open(true);
    host.closable.set(false);
    await fixture.whenStable();
    await pressEscape();
    expect(host.visible()).toBe(true);

    host.closable.set(true);
    await fixture.whenStable();
    await pressEscape();
    expect(host.visible()).toBe(false);
  });

  it('stops listening once the dialog is closed', async () => {
    const remove = vi.spyOn(document, 'removeEventListener');
    const add = vi.spyOn(document, 'addEventListener');
    const count = (spy: typeof add | typeof remove) => spy.mock.calls.filter(([type]) => type === 'keydown').length;
    await open(false);
    host.closable.set(true);
    await fixture.whenStable();
    host.visible.set(false);
    await fixture.whenStable();

    expect(count(add)).toBeGreaterThan(0);
    expect(count(remove)).toBe(count(add));
    vi.restoreAllMocks();
  });
});
