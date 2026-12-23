import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { SEARCH_DEBOUNCE_MS, SearchInput } from './search-input';

@Component({
  imports: [SearchInput],
  template: `<app-search-input testId="search" placeholder="Search persons" [value]="query()" (queryChange)="onSearch($event)" />`,
})
class Host {
  searches: string[] = [];
  readonly query = signal('');
  onSearch = (text: string) => {
    this.searches.push(text);
  };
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

  it('shows a restored search and an emptied one', () => {
    fixture.componentInstance.query.set('Strauss');
    fixture.detectChanges();
    expect(input.value).toBe('Strauss');
    fixture.componentInstance.query.set('');
    fixture.detectChanges();
    expect(input.value).toBe('');
  });

  it('leaves the text alone while typing goes on, also a space at its end', () => {
    // The page takes over the search at once, as in the browser
    fixture.componentInstance.onSearch = (text) => {
      fixture.componentInstance.query.set(text);
      fixture.detectChanges();
    };
    type('Johann ');
    vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS);
    expect(fixture.componentInstance.query()).toBe('Johann');
    expect(input.value).toBe('Johann ');
  });
});
