import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { SEARCH_DEBOUNCE_MS, SearchInput } from './search-input';

@Component({
  imports: [SearchInput],
  template: `<app-search-input testId="search" placeholder="Search persons" (queryChange)="searches.push($event)" />`,
})
class Host {
  searches: string[] = [];
}

describe('SearchInput', () => {
  let fixture: ComponentFixture<Host>;
  let input: HTMLInputElement;

  beforeEach(() => {
    vi.useFakeTimers();
    fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    input = fixture.nativeElement.querySelector('[data-testid="search"]');
  });

  afterEach(() => vi.useRealTimers());

  function type(value: string): void {
    input.value = value;
    input.dispatchEvent(new Event('input'));
  }

  it('labels the field with its placeholder', () => {
    expect(input.placeholder).toBe('Search persons');
    expect(input.getAttribute('aria-label')).toBe('Search persons');
  });

  it('emits once typing has paused, with the last text trimmed', () => {
    type('St');
    vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS - 1);
    type('Strauss ');
    vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS - 1);
    expect(fixture.componentInstance.searches).toEqual([]);

    vi.advanceTimersByTime(1);
    expect(fixture.componentInstance.searches).toEqual(['Strauss']);
  });

  // After a failed request, retyping the same query is how the user retries
  it('emits again for the same text after another pause', () => {
    type('Strauss');
    vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS);
    type('Strauss ');
    vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS);
    type('');
    vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS);

    expect(fixture.componentInstance.searches).toEqual(['Strauss', 'Strauss', '']);
  });
});
