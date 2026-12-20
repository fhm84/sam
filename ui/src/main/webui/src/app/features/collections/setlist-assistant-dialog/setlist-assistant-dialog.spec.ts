import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { of, Subject, throwError } from 'rxjs';

import { MessageService } from '@openng/optimus-ui/api';

import { SetlistAssistantDialog } from './setlist-assistant-dialog';
import { CollectionsApiService } from '../../../core/api';
import { TranslationService } from '../../../core/translation.service';

@Component({
  imports: [SetlistAssistantDialog],
  template: `<app-setlist-assistant-dialog collectionId="col-1" [(visible)]="open" (added)="added = added + 1" />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Host {
  readonly open = signal(false);
  added = 0;
}

describe('SetlistAssistantDialog', () => {
  let api: { suggestItems: ReturnType<typeof vi.fn>; addItem: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    api = {
      suggestItems: vi.fn().mockReturnValue(
        of({ items: [{ sheetId: 's1', title: 'March', rationale: 'A lively opener' }, { sheetId: 's2', title: 'Waltz' }] }),
      ),
      addItem: vi.fn().mockReturnValue(of({})),
    };
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        MessageService,
        { provide: CollectionsApiService, useValue: api },
        { provide: TranslationService, useValue: { t: (k: string) => k } },
      ],
    });
  });

  afterEach(() => document.body.querySelectorAll('.p-dialog-mask, .p-dialog').forEach((e) => e.remove()));

  function open() {
    const fixture = TestBed.createComponent(Host);
    fixture.componentInstance.open.set(true);
    fixture.detectChanges();
    const q = (selector: string) => document.querySelector<HTMLElement>(selector);
    const ask = (goal: string) => {
      const input = q('[data-testid="input-assistant-goal"]') as HTMLTextAreaElement;
      input.value = goal;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      (q('[data-testid="btn-request-suggestions"] button') as HTMLButtonElement).click();
      fixture.detectChanges();
    };
    return { fixture, host: fixture.componentInstance, q, ask };
  }

  it('suggests sheets for the goal and adds one, which leaves the list', () => {
    const { fixture, host, q, ask } = open();
    ask('A summer concert');
    expect(api.suggestItems).toHaveBeenCalledWith('col-1', { goal: 'A summer concert' });
    expect(q('[data-testid="suggestion-s1"]')!.textContent).toContain('A lively opener');

    (q('[data-testid="btn-add-suggestion-s1"] button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(api.addItem).toHaveBeenCalledWith('col-1', { type: 'SHEET', sheetId: 's1' });
    expect(host.added).toBe(1);
    expect(q('[data-testid="suggestion-s1"]')).toBeNull();
    expect(q('[data-testid="suggestion-s2"]')).not.toBeNull();
  });

  it('says so when nothing fits', () => {
    api.suggestItems.mockReturnValue(of({ items: [] }));
    const { q, ask } = open();
    ask('Something impossible');
    expect(q('[data-testid="dialog-ai-assistant"]')!.textContent).toContain('collections.items.assistant.noResults');
  });

  it('stops spinning when the request fails', () => {
    const response = new Subject<never>();
    api.suggestItems.mockReturnValue(response);
    const { fixture, q, ask } = open();
    ask('Goal');
    const button = () => q('[data-testid="btn-request-suggestions"] button') as HTMLButtonElement;
    expect(button().disabled).toBe(true);
    response.error(new Error('offline'));
    fixture.detectChanges();
    expect(button().disabled).toBe(false);
  });

  it('keeps a suggestion whose adding failed', () => {
    const { fixture, host, q, ask } = open();
    ask('Goal');
    api.addItem.mockReturnValue(throwError(() => new Error('offline')));
    (q('[data-testid="btn-add-suggestion-s1"] button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(host.added).toBe(0);
    expect(q('[data-testid="suggestion-s1"]')).not.toBeNull();
  });
  it('drops suggestions asked for before the dialog was opened again', () => {
    const response = new Subject<{ items: { sheetId: string; title: string }[] }>();
    api.suggestItems.mockReturnValue(response);
    const { fixture, host, q, ask } = open();
    ask('Goal');
    host.open.set(false);
    fixture.detectChanges();
    host.open.set(true);
    fixture.detectChanges();

    response.next({ items: [{ sheetId: 's1', title: 'March' }] });
    fixture.detectChanges();
    expect(q('[data-testid="suggestion-s1"]')).toBeNull();
    // Not still loading: a new goal can be asked for
    const goal = q('[data-testid="input-assistant-goal"]') as HTMLTextAreaElement;
    goal.value = 'Another goal';
    goal.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect((q('[data-testid="btn-request-suggestions"] button') as HTMLButtonElement).disabled).toBe(false);
  });
});
