import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { of, Subject } from 'rxjs';

import { MessageService } from '@openng/optimus-ui/api';

import { CollectionItemDialog } from './collection-item-dialog';
import { CollectionsApiService } from '../../../core/api';
import { TranslationService } from '../../../core/translation.service';
import { CollectionItem } from '../../../model/datamodels';

/** An OnPush page around the dialog, as the collection's page is. */
@Component({
  imports: [CollectionItemDialog],
  template: `<app-collection-item-dialog
    collectionId="col-1"
    [item]="item()"
    [draftText]="draft()"
    [interval]="interval()"
    [timed]="timed()"
    [(visible)]="open"
    (saved)="saved = saved + 1"
  />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Host {
  readonly item = signal<CollectionItem | null>(null);
  readonly draft = signal<string | null>(null);
  readonly interval = signal(false);
  readonly timed = signal(true);
  readonly open = signal(false);
  saved = 0;
}

describe('CollectionItemDialog', () => {
  let api: { addItem: ReturnType<typeof vi.fn>; updateItem: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    api = { addItem: vi.fn().mockReturnValue(of({})), updateItem: vi.fn().mockReturnValue(of({})) };
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        MessageService,
        { provide: CollectionsApiService, useValue: api },
        { provide: TranslationService, useValue: { t: (k: string) => k } },
      ],
    });
  });

  function open(item: CollectionItem | null = null, draft: string | null = null, options: { interval?: boolean; timed?: boolean } = {}) {
    const fixture = TestBed.createComponent(Host);
    const host = fixture.componentInstance;
    host.item.set(item);
    host.draft.set(draft);
    host.interval.set(options.interval ?? false);
    host.timed.set(options.timed ?? true);
    host.open.set(true);
    fixture.detectChanges();
    const q = <T extends Element>(id: string) => document.querySelector<T>(`[data-testid="${id}"]`);
    const type = (id: string, value: string) => {
      const input = q<HTMLInputElement | HTMLTextAreaElement>(id)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    return { fixture, host, q, type };
  }

  afterEach(() => document.body.querySelectorAll('.p-dialog-mask, .p-dialog').forEach((e) => e.remove()));

  it('adds an interval with its text and minutes filled in', () => {
    const { q } = open(null, null, { interval: true });
    q('btn-save-add-text-block')!.querySelector('button')!.click();
    expect(api.addItem).toHaveBeenCalledWith(
      'col-1',
      expect.objectContaining({ type: 'TEXT', textContent: 'collections.items.interval', duration: 'PT20M' }),
    );
  });

  it('shows and keeps the minutes of a text block', () => {
    const item = { id: 'i1', identifier: '', type: 'TEXT', textContent: 'Speech', duration: 'PT1H5M' } as unknown as CollectionItem;
    const { q } = open(item);
    expect(q('input-minutes')!.querySelector('input')!.value).toBe('65');
    q('btn-save-edit')!.querySelector('button')!.click();
    expect(api.updateItem).toHaveBeenCalledWith('col-1', 'i1', expect.objectContaining({ duration: 'PT65M' }));
  });

  it('asks for minutes only in a setlist', () => {
    expect(open(null, null, { timed: false }).q('input-minutes')).toBeNull();
  });

  it('adds a text block once its text is filled in', () => {
    const { fixture, host, q, type } = open();
    expect(q('dialog-add-text-block')).not.toBeNull();
    expect(q<HTMLButtonElement>('btn-save-add-text-block')!.querySelector('button')!.disabled).toBe(true);

    type('input-identifier', 'Intro');
    type('input-text-content', 'Welcome to our concert');
    q('btn-save-add-text-block')!.querySelector('button')!.click();
    fixture.detectChanges();

    expect(api.addItem).toHaveBeenCalledWith('col-1', { type: 'TEXT', identifier: 'Intro', textContent: 'Welcome to our concert' });
    expect(host.open()).toBe(false);
    expect(host.saved).toBe(1);
  });

  it("edits a sheet's label, which may stay empty", () => {
    const sheetItem = { id: 'i1', type: 'SHEET', identifier: 'A1', title: 'March', sheetId: 's1' } as CollectionItem;
    const { fixture, q, type } = open(sheetItem);
    expect(q('dialog-edit-item')!.textContent).toContain('March');
    expect(q('input-text-content')).toBeNull();

    type('input-identifier', '');
    q('btn-save-edit')!.querySelector('button')!.click();
    fixture.detectChanges();

    expect(api.updateItem).toHaveBeenCalledWith('col-1', 'i1', { ...sheetItem, identifier: '' });
  });

  it('fills a text block with the drafted text', () => {
    const textItem = { id: 'i2', type: 'TEXT', identifier: 'B', textContent: 'Old' } as CollectionItem;
    const { fixture, q } = open(textItem, 'Drafted');
    expect(q<HTMLTextAreaElement>('input-text-content')!.value).toBe('Drafted');
    q('btn-save-edit')!.querySelector('button')!.click();
    fixture.detectChanges();
    expect(api.updateItem).toHaveBeenCalledWith('col-1', 'i2', { ...textItem, textContent: 'Drafted' });
  });

  it('keeps the dialog open with Save usable again when saving fails', () => {
    // The answer comes later, as from the server: the button spins in between
    const response = new Subject<never>();
    api.addItem.mockReturnValue(response);
    const { fixture, host, q, type } = open();
    type('input-text-content', 'Text');
    q('btn-save-add-text-block')!.querySelector('button')!.click();
    fixture.detectChanges();
    expect(q('btn-save-add-text-block')!.querySelector('button')!.disabled).toBe(true);

    response.error(new Error('offline'));
    fixture.detectChanges();

    expect(host.open()).toBe(true);
    const save = q('btn-save-add-text-block')!.querySelector('button')!;
    expect(save.disabled).toBe(false);
    expect(save.querySelector('.pi-spin, .p-button-loading-icon')).toBeNull();
  });
  it('fills in a draft that arrives while the dialog is open for another block', () => {
    const blockA = { id: 'a', type: 'TEXT', identifier: 'A', textContent: 'Text A' } as CollectionItem;
    const blockB = { id: 'b', type: 'TEXT', identifier: 'B', textContent: 'Text B' } as CollectionItem;
    const { fixture, host, q } = open(blockB);
    expect(q<HTMLTextAreaElement>('input-text-content')!.value).toBe('Text B');

    host.item.set(blockA);
    host.draft.set('Draft for A');
    fixture.detectChanges();
    expect(q<HTMLInputElement>('input-identifier')!.value).toBe('A');
    expect(q<HTMLTextAreaElement>('input-text-content')!.value).toBe('Draft for A');

    q('btn-save-edit')!.querySelector('button')!.click();
    fixture.detectChanges();
    expect(api.updateItem).toHaveBeenCalledWith('col-1', 'a', { ...blockA, textContent: 'Draft for A' });
  });

  it('a save answered after closing and opening again keeps Save disabled until then, and leaves the dialog open', () => {
    const response = new Subject<void>();
    api.addItem.mockReturnValue(response);
    const { fixture, host, q, type } = open();
    type('input-text-content', 'First');
    q('btn-save-add-text-block')!.querySelector('button')!.click();
    fixture.detectChanges();

    host.open.set(false);
    fixture.detectChanges();
    host.open.set(true);
    fixture.detectChanges();
    type('input-text-content', 'Second');
    expect(q('btn-save-add-text-block')!.querySelector('button')!.disabled).toBe(true);

    response.next();
    response.complete();
    fixture.detectChanges();
    expect(host.saved).toBe(1);
    expect(host.open()).toBe(true);
    expect(q<HTMLTextAreaElement>('input-text-content')!.value).toBe('Second');
    expect(q('btn-save-add-text-block')!.querySelector('button')!.disabled).toBe(false);
  });
});
