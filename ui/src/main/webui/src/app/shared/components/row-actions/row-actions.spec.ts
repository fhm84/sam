import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';

import { RowActions } from './row-actions';

describe('RowActions', () => {
  // Optimus shows labels as text unless an item says `escape: false`, which ESLint rejects
  it('shows markup in a menu label as text', async () => {
    const label = 'Remove "Band <b>One</b> <img src="x">"';
    await TestBed.configureTestingModule({ imports: [RowActions], providers: [provideNoopAnimations()] }).compileComponents();
    const fixture = TestBed.createComponent(RowActions);
    fixture.componentRef.setInput('items', [{ label }]);
    await fixture.whenStable();

    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.actions-narrow button')!.click();
    await fixture.whenStable();

    const shown = document.querySelector('.p-menu-item-label');
    expect(shown?.textContent).toBe(label);
    expect(shown?.children.length).toBe(0);
  });
});
