import { NgTemplateOutlet } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { provideNoopAnimations } from '@angular/platform-browser/animations';

import { AutoComplete } from '@openng/optimus-ui/autocomplete';
import { ConfirmationService } from '@openng/optimus-ui/api';
import { provideOptimus } from '@openng/optimus-ui/config';
import { ConfirmDialog } from '@openng/optimus-ui/confirmdialog';
import { Dialog } from '@openng/optimus-ui/dialog';
import { Drawer } from '@openng/optimus-ui/drawer';
import { Panel } from '@openng/optimus-ui/panel';
import { Tab, TabList, Tabs } from '@openng/optimus-ui/tabs';

import { passThrough } from './optimus-pass-through';
import { TranslationParams, TranslationService } from './translation.service';

const language = signal('de');
const translation = {
  t: (key: string, params?: TranslationParams) => [language(), key, ...Object.values(params ?? {})].join(' '),
};
const translated = { provide: TranslationService, useValue: translation };

@Component({
  imports: [Panel],
  template: `<p-panel id="notes" [header]="header()" [toggleable]="true" [collapsed]="true">Text</p-panel>`,
})
class PanelHost {
  readonly header = signal('Notizen');
}

@Component({
  imports: [AutoComplete, FormsModule],
  template: `<p-autocomplete [multiple]="true" [typeahead]="false" [(ngModel)]="tags" />`,
})
class TagsHost {
  readonly tags = signal(['Marsch', 'Polka']);
}

@Component({
  imports: [Dialog, Drawer, Tabs, TabList, Tab, NgTemplateOutlet],
  template: `
    <ng-template #tabs>
      <p-tabs value="0"><p-tablist><p-tab value="0">One</p-tab><p-tab value="1">Two</p-tab></p-tablist></p-tabs>
    </ng-template>
    <p-dialog header="Dialog" [visible]="open() === 'dialog'" (visibleChange)="$event || open.set('')">
      <ng-container *ngTemplateOutlet="tabs" />
    </p-dialog>
    <p-drawer header="Drawer" [visible]="open() === 'drawer'" (visibleChange)="$event || open.set('')">
      <ng-container *ngTemplateOutlet="tabs" />
    </p-drawer>
  `,
})
class TabsHost {
  readonly open = signal('');
}

@Component({
  imports: [Dialog, Drawer, ConfirmDialog],
  template: `
    <p-dialog header="Dialog" [visible]="open() === 'dialog'" />
    <p-drawer header="Drawer" [visible]="open() === 'drawer'" />
    <p-confirmdialog />
  `,
})
class Host {
  readonly open = signal('');
  readonly confirmations = inject(ConfirmationService);
}

describe('passThrough', () => {
  beforeEach(() => language.set('de'));

  const show: Record<string, (host: Host) => void> = {
    dialog: (host) => host.open.set('dialog'),
    drawer: (host) => host.open.set('drawer'),
    confirmdialog: (host) => host.confirmations.confirm({ message: 'Delete?' }),
  };

  for (const [name, open] of Object.entries(show)) {
    it(`names the close button of p-${name} in the user's language`, async () => {
      await TestBed.configureTestingModule({
        imports: [Host],
        providers: [translated, ConfirmationService, provideNoopAnimations(), provideOptimus({ pt: passThrough })],
      }).compileComponents();
      const fixture = TestBed.createComponent(Host);
      await fixture.whenStable();

      open(fixture.componentInstance);
      await fixture.whenStable();

      const buttons = [...document.querySelectorAll('button')];
      expect(buttons.filter((b) => !b.textContent?.trim()).map((b) => b.getAttribute('aria-label'))).toEqual(['de optimus.aria.close']);
    });
  }

  it('puts the title and the open state on the button that folds a panel', async () => {
    await TestBed.configureTestingModule({
      imports: [PanelHost],
      providers: [translated, provideNoopAnimations(), provideOptimus({ pt: passThrough })],
    }).compileComponents();
    const fixture = TestBed.createComponent(PanelHost);
    await fixture.whenStable();
    const panel = fixture.nativeElement as HTMLElement;
    const button = panel.querySelector('button')!;
    const read = () => ['aria-label', 'aria-expanded', 'aria-controls'].map((name) => button.getAttribute(name));

    expect(read()).toEqual(['Notizen', 'false', 'notes_content']);
    expect(panel.querySelector('[role="button"]')).toBeNull(); // Optimus' wrapper is no second button

    button.click();
    fixture.componentInstance.header.set('Notes');
    await fixture.whenStable();
    expect(read()).toEqual(['Notes', 'true', 'notes_content']);
  });

  it('names the button that removes an entry after that entry, in the current language', async () => {
    await TestBed.configureTestingModule({
      imports: [TagsHost],
      providers: [translated, provideNoopAnimations(), provideOptimus({ pt: passThrough })],
    }).compileComponents();
    const fixture = TestBed.createComponent(TagsHost);
    await fixture.whenStable();
    const names = () =>
      [...(fixture.nativeElement as HTMLElement).querySelectorAll('.p-chip [role="button"]')].map((b) =>
        b.getAttribute('aria-label'),
      );
    expect(names()).toEqual(['de aria.removeEntry Marsch', 'de aria.removeEntry Polka']);

    language.set('en');
    await fixture.whenStable();
    expect(names()).toEqual(['en aria.removeEntry Marsch', 'en aria.removeEntry Polka']);
  });

  it.each(['dialog', 'drawer'])('closes a %s on Escape while one of its tabs has the focus', async (name) => {
    // jsdom has none, and the tab list watches its size
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
    await TestBed.configureTestingModule({
      imports: [TabsHost],
      providers: [translated, provideNoopAnimations(), provideOptimus({ pt: passThrough })],
    }).compileComponents();
    const fixture = TestBed.createComponent(TabsHost);
    fixture.componentInstance.open.set(name);
    await fixture.whenStable();
    const press = async (key: string) => {
      const which = key === 'Escape' ? 27 : 35;
      const event = new KeyboardEvent('keydown', { key, code: key, keyCode: which, which, bubbles: true });
      document.querySelector(`.p-${name} p-tab`)!.dispatchEvent(event);
      await fixture.whenStable();
    };

    await press('End');
    expect(fixture.componentInstance.open()).toBe(name);
    await press('Escape');
    expect(fixture.componentInstance.open()).toBe('');
    vi.unstubAllGlobals();
  });
});
