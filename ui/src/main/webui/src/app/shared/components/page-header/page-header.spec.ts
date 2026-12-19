import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { PageHeader } from './page-header';

@Component({
  imports: [PageHeader],
  template: `
    <app-page-header [title]="title" [subtitle]="subtitle">
      <button type="button" data-testid="action">New</button>
    </app-page-header>
  `,
})
class Host {
  title = 'Persons';
  subtitle = 'Composers and arrangers';
}

describe('PageHeader', () => {
  function render(subtitle = 'Composers and arrangers'): HTMLElement {
    const fixture = TestBed.createComponent(Host);
    fixture.componentInstance.subtitle = subtitle;
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  it('shows the title as the page heading and the subtitle below it', () => {
    const page = render();
    expect(page.querySelector('h1')?.textContent?.trim()).toBe('Persons');
    expect(page.querySelector('p')?.textContent?.trim()).toBe('Composers and arrangers');
  });

  it('leaves out an empty subtitle', () => {
    const page = render('');
    expect(page.querySelector('p')).toBeNull();
  });

  it('puts the projected actions at the end of the toolbar', () => {
    const page = render();
    const action = page.querySelector('[data-testid="action"]');
    expect(action).not.toBeNull();
    expect(action?.closest('.p-toolbar-end')).not.toBeNull();
  });
});
