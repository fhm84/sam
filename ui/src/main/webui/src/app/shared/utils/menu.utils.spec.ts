import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';

import { SplitButton } from '@openng/optimus-ui/splitbutton';

import { splitMenuItems } from './menu.utils';

describe('splitMenuItems', () => {
  // jsdom has no matchMedia, which the menu asks for its breakpoint
  beforeEach(() =>
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
  );
  afterEach(() => vi.unstubAllGlobals());

  it('shows markup in a split button label as text', async () => {
    const label = 'Parts for "Band <b>One</b> <img src="x">"';
    await TestBed.configureTestingModule({
      imports: [SplitButton],
      providers: [provideNoopAnimations(), provideRouter([])],
    }).compileComponents();
    const fixture = TestBed.createComponent(SplitButton);
    fixture.componentRef.setInput('model', splitMenuItems([{ label }]));
    await fixture.whenStable();

    const buttons = (fixture.nativeElement as HTMLElement).querySelectorAll('button');
    buttons[buttons.length - 1].click();
    await fixture.whenStable();

    const shown = document.querySelector('.p-tieredmenu-item-label');
    expect(shown?.textContent?.trim()).toBe(label);
    expect(shown?.children.length).toBe(0);
  });
});
