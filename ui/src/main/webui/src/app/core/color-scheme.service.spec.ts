import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideOptimus } from '@openng/optimus-ui/config';
import { Theme } from '@openng/optimus-ui-themes';
import Aura from '@openng/optimus-ui-themes/aura';

import { ColorSchemeService } from './color-scheme.service';
import { ThemeService } from './theme.service';

describe('ColorSchemeService', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideOptimus({ theme: { preset: Aura, options: { darkModeSelector: '.dark' } } }),
        { provide: ThemeService, useValue: { dark: signal(false) } },
      ],
    });
  });
  afterEach(() => localStorage.clear());

  const primary = () => Theme.getPreset().semantic.primary[500];

  /** Starts the scheme as the app does, before Optimus has applied its own theme. */
  function start(): ColorSchemeService {
    const service = TestBed.inject(ColorSchemeService);
    service.initialize();
    TestBed.tick();
    return service;
  }

  it('starts in indigo, also in the Optimus components', () => {
    start();
    expect(primary()).toBe('{indigo.500}');
    expect(Theme.getOptions().darkModeSelector).toBe('.dark');
  });

  it('starts in the scheme the user picked', () => {
    localStorage.setItem('sam-color-scheme', 'rose');
    expect(start().current()).toBe('rose');
    expect(primary()).toBe('{rose.500}');
  });

  it('switches while the app runs, and remembers it', () => {
    const service = start();
    service.apply('amber');
    TestBed.tick();
    expect(primary()).toBe('{amber.500}');
    expect(localStorage.getItem('sam-color-scheme')).toBe('amber');
  });
});
