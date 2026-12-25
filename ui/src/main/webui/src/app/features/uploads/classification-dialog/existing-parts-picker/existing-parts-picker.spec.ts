import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ExistingPartsPicker } from './existing-parts-picker';
import { TranslationService } from '../../../../core/translation.service';
import { Instrumentation } from '../../../../model/datamodels';

const part = (id: string, name: string) => ({ id, instrument: { id: name, name } }) as Instrumentation;

@Component({
  imports: [ExistingPartsPicker],
  template: `<app-existing-parts-picker [parts]="parts()" [loading]="loading()" [(selected)]="selected" />`,
})
class Host {
  readonly parts = signal<Instrumentation[]>([]);
  readonly loading = signal(true);
  readonly selected = signal<Set<string>>(new Set());
}

describe('ExistingPartsPicker', () => {
  it('lists the parts once they are loaded; ticking one selects it', () => {
    TestBed.configureTestingModule({
      providers: [{ provide: TranslationService, useValue: { t: (k: string) => k } }],
    });
    const fixture = TestBed.createComponent(Host);
    const host = fixture.componentInstance;
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('classification.additionalLinks.loading');

    host.loading.set(false);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('classification.additionalLinks.empty');

    host.parts.set([part('p1', 'Horn'), part('p2', 'Tuba')]);
    fixture.detectChanges();
    (fixture.nativeElement.querySelector('label[for="add-instr-p2"]') as HTMLElement).click();
    fixture.detectChanges();
    expect(host.selected()).toEqual(new Set(['p2']));
  });
});
