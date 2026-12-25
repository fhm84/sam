import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { MultiSelect } from '@openng/optimus-ui/multiselect';
import { Select } from '@openng/optimus-ui/select';

import { BestMatchFirst } from './best-match-first';

@Component({
  imports: [BestMatchFirst, MultiSelect, Select],
  template: `
    <p-select appBestMatchFirst [options]="options" optionLabel="label" [filter]="true" filterBy="label,aliases" />
    <p-multiselect appBestMatchFirst [options]="options" optionLabel="label" [filter]="true" />
    <p-select class="plain" [options]="options" optionLabel="label" [filter]="true" />
  `,
})
class Host {
  readonly options = [{ label: 'Alt-Horn' }, { label: 'Horn' }, { label: 'Oboe', aliases: ['Hoboe', 'Hautbois'] }];
}

describe('BestMatchFirst', () => {
  function search(selector: string, query: string): string[] {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const select = fixture.debugElement.query(By.css(selector)).componentInstance as Select | MultiSelect;
    select._filterValue.set(query);
    return (select.visibleOptions() as { label: string }[]).map((option) => option.label);
  }

  it('orders a select by the best match', () => {
    expect(search('p-select', 'horn')).toEqual(['Horn', 'Alt-Horn']);
    expect(search('p-select', '')).toEqual(['Alt-Horn', 'Horn', 'Oboe']);
  });

  it('looks into lists such as aliases when filterBy names them', () => {
    expect(search('p-select', 'hautbois')).toEqual(['Oboe']);
    expect(search('p-multiselect', 'hautbois')).toEqual([]);
  });

  it('orders a multiselect too, and leaves other selects alone', () => {
    expect(search('p-multiselect', 'horn')).toEqual(['Horn', 'Alt-Horn']);
    expect(search('p-select.plain', 'horn')).toEqual(['Alt-Horn', 'Horn']);
  });
});
