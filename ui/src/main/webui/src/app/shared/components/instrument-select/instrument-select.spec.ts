import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, NgModel, ReactiveFormsModule } from '@angular/forms';
import { By } from '@angular/platform-browser';
import { Select } from '@openng/optimus-ui/select';
import { of } from 'rxjs';

import { InstrumentSelect } from './instrument-select';
import { InstrumentsApiService } from '../../../core/api/instruments-api.service';

@Component({
  imports: [ReactiveFormsModule, InstrumentSelect],
  template: `<app-instrument-select inputId="instrument" [formControl]="control" />`,
})
class Host {
  readonly control = new FormControl<string | null>('horn');
}

describe('InstrumentSelect', () => {
  const find = vi.fn(() =>
    of({ data: [{ id: 'tuba', name: 'Tuba' }, { id: 'horn', name: 'Horn', transposition: 'F' }], totalCount: 2 }),
  );

  function render() {
    TestBed.configureTestingModule({ providers: [{ provide: InstrumentsApiService, useValue: { find } }] });
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const selectEl = fixture.debugElement.query(By.directive(Select));
    return { fixture, selectEl, select: selectEl.componentInstance as Select };
  }

  beforeEach(() => find.mockClear());
  afterEach(() => vi.unstubAllGlobals());

  it('offers the catalogue and shows the form value', () => {
    const { fixture, selectEl, select } = render();
    fixture.detectChanges();
    expect(select.options).toEqual([
      { label: 'Tuba', value: 'tuba' },
      { label: 'Horn (F)', value: 'horn' },
    ]);
    expect(selectEl.injector.get(NgModel).model).toBe('horn');
    expect(fixture.nativeElement.querySelector('#instrument')).not.toBeNull();
  });

  it('writes the chosen ID to the form control', () => {
    const { fixture, selectEl } = render();
    selectEl.triggerEventHandler('ngModelChange', 'tuba');
    expect(fixture.componentInstance.control.value).toBe('tuba');
  });

  it('follows the control being disabled', () => {
    const { fixture, selectEl } = render();
    fixture.componentInstance.control.disable();
    fixture.detectChanges();
    expect(selectEl.nativeElement.classList).toContain('p-disabled');
  });

  it('searches for all that was typed on the closed field, also before the list was open', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
    const { fixture, select } = render();
    fixture.componentInstance.control.setValue(null);
    fixture.detectChanges();
    document.body.appendChild(fixture.nativeElement);
    const field = fixture.nativeElement.querySelector('#instrument') as HTMLElement;
    field.focus();
    for (const key of ['Shift', 'H', 'o']) {
      field.dispatchEvent(new KeyboardEvent('keydown', { key, code: key, bubbles: true }));
    }
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(select.filterViewChild?.nativeElement.value).toBe('Ho');
    });
    expect(select.visibleOptions()).toEqual([{ label: 'Horn (F)', value: 'horn' }]);
    await new Promise((resolve) => setTimeout(resolve)); // the select aligns its list once more
    fixture.destroy(); // while matchMedia is still stubbed
  });

  it('shares one request between selects', () => {
    render();
    TestBed.createComponent(Host).detectChanges();
    expect(find).toHaveBeenCalledTimes(1);
  });
});
