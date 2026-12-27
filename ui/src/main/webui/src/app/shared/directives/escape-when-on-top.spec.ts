import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';

import { Dialog } from '@openng/optimus-ui/dialog';
import { Drawer } from '@openng/optimus-ui/drawer';
import { ZIndexUtils } from '@openng/optimus-ui/utils';

import { EscapeWhenOnTop } from './escape-when-on-top';

@Component({
  imports: [Dialog, Drawer, EscapeWhenOnTop],
  template: `
    <p-drawer appEscapeWhenOnTop [(visible)]="drawer" />
    <p-dialog header="Dialog" appendTo="body" [modal]="true" [(visible)]="dialog" />
  `,
})
class Host {
  readonly drawer = signal(false);
  readonly dialog = signal(false);
}

describe('EscapeWhenOnTop', () => {
  it('closes the dialog on top first, then the drawer', async () => {
    TestBed.configureTestingModule({ providers: [provideNoopAnimations()] });
    const fixture = TestBed.createComponent(Host);
    const host = fixture.componentInstance;
    const pressEscape = async () => {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
      await fixture.whenStable();
    };
    host.drawer.set(true);
    await fixture.whenStable();
    host.dialog.set(true);
    await fixture.whenStable();

    await pressEscape();
    expect([host.dialog(), host.drawer()]).toEqual([false, true]);
    // A tooltip is in Optimus' layer order, too
    const tooltip = document.createElement('div');
    ZIndexUtils.set('tooltip', tooltip, 1100);
    await pressEscape();
    ZIndexUtils.clear(tooltip);
    expect(host.drawer()).toBe(false);
  });
});
