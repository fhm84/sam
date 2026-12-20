import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';

import { ExistingPartsPicker } from './existing-parts-picker';
import { InstrumentationsApiService } from '../../../../core/api/instrumentations-api.service';
import { TranslationService } from '../../../../core/translation.service';
import { Instrumentation } from '../../../../model/datamodels';

const part = (id: string, name: string) => ({ id, instrument: { id: name, name } }) as Instrumentation;

@Component({
  imports: [ExistingPartsPicker],
  template: `<app-existing-parts-picker [sheetId]="sheetId()" [(selected)]="selected" />`,
})
class Host {
  readonly sheetId = signal('sheet-1');
  readonly selected = signal<Set<string>>(new Set());
}

describe('ExistingPartsPicker', () => {
  let lists: Record<string, Subject<Instrumentation[]>>;

  beforeEach(() => {
    lists = {};
    TestBed.configureTestingModule({
      providers: [
        { provide: InstrumentationsApiService, useValue: { list: (id: string) => (lists[id] = new Subject()) } },
        { provide: TranslationService, useValue: { t: (k: string) => k } },
      ],
    });
  });

  it('lists the parts of the sheet; ticking one selects it', () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('classification.additionalLinks.loading');

    lists['sheet-1'].next([part('p1', 'Horn'), part('p2', 'Tuba')]);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Tuba');
    (fixture.nativeElement.querySelector('label[for="add-instr-p2"]') as HTMLElement).click();
    fixture.detectChanges();
    expect(fixture.componentInstance.selected()).toEqual(new Set(['p2']));
  });

  it('another sheet starts with nothing selected, and a late list of the earlier one is dropped', () => {
    const fixture = TestBed.createComponent(Host);
    const host = fixture.componentInstance;
    fixture.detectChanges();
    host.selected.set(new Set(['p1']));

    host.sheetId.set('sheet-2');
    fixture.detectChanges();
    expect(host.selected()).toEqual(new Set());

    lists['sheet-2'].next([part('p9', 'Flute')]);
    lists['sheet-1'].next([part('p1', 'Horn')]);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Flute');
    expect(fixture.nativeElement.textContent).not.toContain('Horn');
  });
});
