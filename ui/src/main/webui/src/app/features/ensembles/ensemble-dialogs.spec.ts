import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { of, Subject } from 'rxjs';

import { ConfirmationService, MessageService } from '@openng/optimus-ui/api';

import { EnsembleMemberships } from './ensemble-memberships';
import { VoiceOptions } from './voice-options';
import { EnsemblesApiService, InstrumentsApiService, MembersApiService, PersonsApiService } from '../../core/api';
import { TranslationService } from '../../core/translation.service';
import { EnsembleMembership, VoiceOption } from '../../model/datamodels';

/** The ensemble's page is OnPush: a Save button must still stop spinning after a failed request. */
@Component({
  imports: [EnsembleMemberships, VoiceOptions],
  template: `
    <app-ensemble-memberships ensembleId="e1" />
    <app-voice-options ensembleId="e1" voiceId="v1" />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Host {}

describe('ensemble dialogs under an OnPush page', () => {
  let ensemblesApi: Record<string, ReturnType<typeof vi.fn>>;

  beforeEach(() => {
    // The tables' frozen action columns observe their size; the test DOM has no ResizeObserver
    globalThis.ResizeObserver ??= class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
    ensemblesApi = {
      listMembers: vi.fn().mockReturnValue(of([])),
      listVoices: vi.fn().mockReturnValue(of([{ id: 'v1', label: 'Trumpet 1' }])),
      listVoiceOptions: vi.fn().mockReturnValue(of([])),
      addMember: vi.fn(),
      updateMember: vi.fn(),
      updateVoiceOption: vi.fn(),
    };
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        MessageService,
        ConfirmationService,
        { provide: EnsemblesApiService, useValue: ensemblesApi },
        { provide: MembersApiService, useValue: { find: () => of({ data: [], totalCount: 0 }) } },
        { provide: PersonsApiService, useValue: { find: () => of({ data: [], totalCount: 0 }) } },
        { provide: InstrumentsApiService, useValue: { list: () => of([{ id: 'TRUMPET_BB', name: 'Trumpet' }]), find: () => of({ data: [{ id: 'TRUMPET_BB', name: 'Trumpet' }], totalCount: 1 }) } },
        { provide: TranslationService, useValue: { t: (k: string, params?: { order?: string }) => (params?.order ? `${k} ${params.order}` : k) } },
      ],
    });
  });

  afterEach(() => document.body.querySelectorAll('.p-dialog-mask, .p-dialog').forEach((e) => e.remove()));

  /** The last button of the open dialog: its Save. */
  const saveButton = () => {
    const buttons = document.querySelectorAll<HTMLButtonElement>('.p-dialog .p-dialog-footer button');
    return buttons[buttons.length - 1];
  };

  function render() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    return fixture;
  }

  it("a member's Save works again after a failed update", () => {
    const response = new Subject<never>();
    ensemblesApi['updateMember'].mockReturnValue(response);
    const fixture = render();
    const memberships = fixture.debugElement.query(By.directive(EnsembleMemberships)).componentInstance as any;

    memberships.openEdit({ id: 'm1', member: { id: 'p1', name: 'Alex' }, role: 'MEMBER' } as EnsembleMembership);
    fixture.detectChanges();
    expect(document.querySelector('.p-dialog')!.textContent).toContain('Alex');
    saveButton().click();
    fixture.detectChanges();
    expect(saveButton().disabled).toBe(true);

    response.error(new Error('offline'));
    fixture.detectChanges();
    expect(saveButton().disabled).toBe(false);
  });

  describe('the preferred part', () => {
    const openEdit = (fixture: ReturnType<typeof render>, seat: Partial<EnsembleMembership>) => {
      const memberships = fixture.debugElement.query(By.directive(EnsembleMemberships)).componentInstance as any;
      memberships.openEdit({ id: 'm1', member: { id: 'p1', name: 'Alex' }, role: 'MEMBER', ...seat });
      fixture.detectChanges();
      return memberships;
    };
    const numbers = () => [...document.querySelectorAll<HTMLElement>('[data-testid="edit-preferred-parts"] p-togglebutton')];
    const order = () => document.querySelector('[data-testid="edit-preferred-parts-order"]')?.textContent?.trim();
    const click = (fixture: ReturnType<typeof render>, label: string) => {
      numbers().find((button) => button.textContent?.trim() === label)!.click();
      fixture.detectChanges();
    };

    it('goes by the order of the clicks', () => {
      ensemblesApi['updateMember'].mockReturnValue(new Subject());
      const fixture = render();
      openEdit(fixture, { instrumentId: 'TRUMPET_BB' });
      expect(order()).toBe('ensembles.members.form.preferredPartsNone');

      click(fixture, '3.');
      click(fixture, '1.');
      click(fixture, '2.');
      click(fixture, '3.');
      expect(order()).toBe('ensembles.members.form.preferredPartsOrder 1., ensembles.members.preferredPartElse 2.');
      saveButton().click();
      expect(ensemblesApi['updateMember'].mock.calls[0][2].preferredParts).toEqual([1, 2]);
    });

    it('shows the stored list, also a number that is not offered otherwise', () => {
      const fixture = render();
      openEdit(fixture, { voiceId: 'v1', preferredParts: [8, 2] });
      expect(order()).toBe('ensembles.members.form.preferredPartsOrder 8., ensembles.members.preferredPartElse 2.');
      expect(numbers().map((button) => button.textContent?.trim())).toEqual(['1.', '2.', '3.', '4.', '5.', '6.', '8.']);

      click(fixture, '8.');
      expect(order()).toBe('ensembles.members.form.preferredPartsOrder 2.');
      expect(numbers()).toHaveLength(7);
    });

    it('is left out for a seat without a voice or an instrument, and cleared on save', () => {
      ensemblesApi['updateMember'].mockReturnValue(new Subject());
      const fixture = render();
      const memberships = openEdit(fixture, { role: 'CONDUCTOR', preferredParts: [2] });
      expect(numbers()).toHaveLength(0);
      memberships.onUpdate();
      expect(ensemblesApi['updateMember'].mock.calls[0][2].preferredParts).toEqual([]);
    });
  });

  it("a voice option's Save works again after a failed update", () => {
    const response = new Subject<never>();
    ensemblesApi['updateVoiceOption'].mockReturnValue(response);
    const fixture = render();
    const options = fixture.debugElement.query(By.directive(VoiceOptions)).componentInstance as any;

    options.openEditOption({ id: 'o1', instrumentId: 'TRUMPET_BB', type: 'PRIMARY' } as VoiceOption);
    fixture.detectChanges();
    saveButton().click();
    fixture.detectChanges();
    expect(saveButton().disabled).toBe(true);

    response.error(new Error('offline'));
    fixture.detectChanges();
    expect(saveButton().disabled).toBe(false);
  });
});
