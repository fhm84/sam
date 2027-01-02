import {
  Component,
  computed,
  inject,
  OnChanges,
  OnInit,
  signal,
  ChangeDetectionStrategy,
  DestroyRef,
  input
} from '@angular/core';
import {
  AbstractControl,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  ValidatorFn,
} from '@angular/forms';
import { TableModule } from '@openng/optimus-ui/table';
import { Dialog } from '@openng/optimus-ui/dialog';
import { ConfirmationService, MenuItem, MessageService } from '@openng/optimus-ui/api';
import { Button } from '@openng/optimus-ui/button';
import { Tag } from '@openng/optimus-ui/tag';
import { Select } from '@openng/optimus-ui/select';
import { Tooltip } from '@openng/optimus-ui/tooltip';
import { IconField } from '@openng/optimus-ui/iconfield';
import { InputIcon } from '@openng/optimus-ui/inputicon';
import { InputText } from '@openng/optimus-ui/inputtext';
import { FloatLabel } from '@openng/optimus-ui/floatlabel';
import { DatePicker } from '@openng/optimus-ui/datepicker';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { TranslationService } from '../../core/translation.service';
import { EnsemblesApiService, MembersApiService, PersonsApiService } from '../../core/api';
import { CreateEnsembleMembership, EnsembleMembership, EnsembleRole, EnsembleVoice, Member, Person } from '../../model/datamodels';

const ROLES: EnsembleRole[] = ['MEMBER', 'GUEST', 'SUBSTITUTE', 'CONDUCTOR'];

/** Substitutes and guests read only their seat's instrument's parts: the server refuses such a seat without one. */
const ROLES_NEEDING_INSTRUMENT: EnsembleRole[] = ['SUBSTITUTE', 'GUEST'];

/** Fails with {@code instrumentRequired} while a substitute or guest seat has no instrument. */
const instrumentForRole: ValidatorFn = (group: AbstractControl): ValidationErrors | null =>
  ROLES_NEEDING_INSTRUMENT.includes(group.get('role')?.value) && !group.get('instrumentId')?.value
    ? { instrumentRequired: true }
    : null;
import { FETCH_ALL_SIZE } from '../../shared/constants';
import { InstrumentSelect } from '../../shared/components/instrument-select/instrument-select';
import { fromLocalDateString, toLocalDateString, todayLocalDateString, formatDate } from '../../shared/utils/date.utils';
import { preferredPartsLabel } from '../../shared/utils/part.utils';
import { PreferredPartsField } from './preferred-parts-field';
import { RowActions } from '../../shared/components/row-actions/row-actions';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

@Component({
  selector: 'app-ensemble-memberships',
  imports: [
    ReactiveFormsModule,
    TableModule,
    Dialog,
    RowActions,
    Button,
    Tag,
    Select,
    InstrumentSelect,
    Tooltip,
    IconField,
    InputIcon,
    InputText,
    FloatLabel,
    DatePicker,
    PreferredPartsField,
    TranslatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ensemble-memberships.html',
})
export class EnsembleMemberships implements OnChanges, OnInit {
  private readonly destroyRef = inject(DestroyRef);

  protected readonly t = inject(TranslationService);
  private readonly api = inject(EnsemblesApiService);
  private readonly membersApi = inject(MembersApiService);
  private readonly personsApi = inject(PersonsApiService);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly messageService = inject(MessageService);

  readonly ensembleId = input.required<string>();

  // ── Table data ────────────────────────────────────────
  protected readonly members = signal<EnsembleMembership[]>([]);
  protected readonly loading = signal(true);

  // ── Reference data ────────────────────────────────────
  protected readonly voices = signal<EnsembleVoice[]>([]);
  private readonly allMembers = signal<Member[]>([]);
  protected readonly filteredMembers = signal<Member[]>([]);

  protected readonly roleOptions = computed(() =>
    ROLES.map((r) => ({ label: this.t.t(`ensembles.members.role.${r}`), value: r })),
  );

  // ── Voice options for Select ──────────────────────────
  protected readonly voiceOptions = computed(() => this.voices().map((v) => ({ label: v.label, value: v.id! })));

  // ── Add dialog ────────────────────────────────────────
  protected readonly addDialogVisible = signal(false);
  protected readonly selectedMember = signal<Member | null>(null);
  protected readonly saving = signal(false);

  protected readonly addForm = new FormGroup({
    voiceId: new FormControl<string | null>(null),
    instrumentId: new FormControl<string | null>(null),
    role: new FormControl<EnsembleRole>('MEMBER', { nonNullable: true }),
    preferredParts: new FormControl<number[]>([], { nonNullable: true }),
    activeUntil: new FormControl<Date | null>(null),
  }, { validators: instrumentForRole });

  // ── Edit dialog ───────────────────────────────────────
  protected readonly editDialogVisible = signal(false);
  protected readonly editingMember = signal<EnsembleMembership | null>(null);

  protected readonly editForm = new FormGroup({
    voiceId: new FormControl<string | null>(null),
    instrumentId: new FormControl<string | null>(null),
    role: new FormControl<EnsembleRole>('MEMBER', { nonNullable: true }),
    preferredParts: new FormControl<number[]>([], { nonNullable: true }),
    activeUntil: new FormControl<Date | null>(null),
  }, { validators: instrumentForRole });

  ngOnInit(): void {
    this.membersApi.find({ size: FETCH_ALL_SIZE })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((res) => {
        const members = res.data ?? [];
        this.allMembers.set(members);
        this.filteredMembers.set(members);
      });
  }

  ngOnChanges(): void {
    if (this.ensembleId()) {
      this.loadMembers();
      this.loadVoices();
    }
  }

  // ── Member filter ───────────────────────────────────
  protected readonly memberFilterQuery = signal('');
  protected readonly creatingMember = signal(false);

  /** Persons matching the filter who have no member profile yet, e.g. an arranger who joins the band. */
  protected readonly personCandidates = signal<Person[]>([]);

  protected onMemberFilterInput(event: Event): void {
    const raw = (event.target as HTMLInputElement).value;
    this.memberFilterQuery.set(raw);
    const query = raw.toLowerCase();
    this.filteredMembers.set(
      this.allMembers().filter((m) => m.name.toLowerCase().includes(query)),
    );
    this.searchPersonCandidates(raw.trim());
  }

  private searchPersonCandidates(query: string): void {
    if (query.length < 2) {
      this.personCandidates.set([]);
      return;
    }
    this.personsApi.find({ name: query, size: 10 })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((res) => {
        // A late answer for an older query must not replace the current candidates
        if (this.memberFilterQuery().trim() !== query) return;
        const memberIds = new Set(this.allMembers().map((m) => m.id));
        this.personCandidates.set((res.data ?? []).filter((p) => !memberIds.has(p.id)));
      });
  }

  protected createMember(): void {
    const name = this.memberFilterQuery().trim();
    if (!name) return;
    this.saveNewMember({ name } as Member);
  }

  /** Gives an existing person a member profile (same ID), so their credits and seats stay one record. */
  protected makeMember(person: Person): void {
    this.saveNewMember({ id: person.id, name: person.name } as Member);
  }

  private saveNewMember(member: Member): void {
    this.creatingMember.set(true);
    this.membersApi.create(member)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (created) => {
          this.creatingMember.set(false);
          this.allMembers.update((list) => [...list, created]);
          this.filteredMembers.update((list) => [...list, created]);
          this.personCandidates.update((list) => list.filter((p) => p.id !== created.id));
          this.selectMember(created);
          this.messageService.add({
            severity: 'success',
            summary: this.t.t('ensembles.members.messages.memberCreated', { name: created.name }),
          });
        },
        error: () => {
          this.creatingMember.set(false);
        },
      });
  }

  protected selectMember(member: Member): void {
    this.selectedMember.set(member);
    // A member's voice seats share one role: start from the role they already have here
    const voiceSeat = this.members().find((m) => m.member.id === member.id && m.voiceId);
    this.addForm.controls.role.setValue(voiceSeat?.role ?? 'MEMBER');
  }

  protected isMemberSelected(member: Member): boolean {
    return this.selectedMember()?.id === member.id;
  }

  protected get canAdd(): boolean {
    return this.selectedMember() !== null && this.addForm.valid;
  }

  // ── Add ───────────────────────────────────────────────
  protected openAdd(): void {
    this.selectedMember.set(null);
    this.filteredMembers.set(this.allMembers());
    this.memberFilterQuery.set('');
    this.personCandidates.set([]);
    this.addForm.reset({ voiceId: null, instrumentId: null, role: 'MEMBER', preferredParts: [], activeUntil: null });
    this.addDialogVisible.set(true);
  }

  protected onAdd(): void {
    if (!this.canAdd) return;
    const raw = this.addForm.getRawValue();
    const payload: CreateEnsembleMembership = {
      memberId: this.selectedMember()!.id!,
      voiceId: raw.voiceId ?? undefined,
      instrumentId: raw.instrumentId ?? undefined,
      role: raw.role,
      preferredParts: this.playsParts(raw) ? raw.preferredParts : [],
      activeUntil: this.untilPayload(raw.activeUntil),
    };
    this.saving.set(true);
    this.api.addMember(this.ensembleId(), payload)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.addDialogVisible.set(false);
          this.messageService.add({
            severity: 'success',
            summary: this.t.t('ensembles.members.messages.created'),
          });
          this.loadMembers();
        },
        error: () => {
          this.saving.set(false);
        },
      });
  }

  // ── Edit ──────────────────────────────────────────────
  protected openEdit(member: EnsembleMembership): void {
    this.editingMember.set({ ...member });
    this.editForm.reset({
      voiceId: member.voiceId ?? null,
      instrumentId: member.instrumentId ?? null,
      role: member.role ?? 'MEMBER',
      preferredParts: member.preferredParts ?? [],
      activeUntil: fromLocalDateString(member.activeUntil),
    });
    this.editDialogVisible.set(true);
  }

  protected onUpdate(): void {
    const editing = this.editingMember();
    if (!editing || this.editForm.invalid) return;
    const raw = this.editForm.getRawValue();
    const payload: EnsembleMembership = {
      member: editing.member,
      voiceId: raw.voiceId ?? undefined,
      instrumentId: raw.instrumentId ?? undefined,
      role: raw.role,
      preferredParts: this.playsParts(raw) ? raw.preferredParts : [],
      activeUntil: this.untilPayload(raw.activeUntil),
    };
    this.saving.set(true);
    this.api.updateMember(this.ensembleId(), editing.id!, payload)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.editDialogVisible.set(false);
          this.messageService.add({
            severity: 'success',
            summary: this.t.t('ensembles.members.messages.updated'),
          });
          this.loadMembers();
        },
        error: () => {
          this.saving.set(false);
        },
      });
  }

  // ── Delete ────────────────────────────────────────────
  protected confirmDelete(member: EnsembleMembership): void {
    this.confirmationService.confirm({
      message: this.t.t('ensembles.members.delete.confirm', { name: member.member.name }),
      header: this.t.t('ensembles.members.delete.header'),
      icon: 'pi pi-exclamation-triangle',
      acceptButtonStyleClass: 'p-button-danger',
      accept: () => {
        this.api.deleteMember(this.ensembleId(), member.id!)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({
            next: () => {
              this.messageService.add({
                severity: 'success',
                summary: this.t.t('ensembles.members.messages.deleted'),
              });
              this.loadMembers();
            },
            error: () => {},
          });
      },
    });
  }

  protected rowMenuItems(member: EnsembleMembership): MenuItem[] {
    return [
      { label: this.t.t('ensembles.members.edit'), icon: 'pi pi-pencil', command: () => this.openEdit(member) },
      { label: this.t.t('common.delete'), icon: 'pi pi-trash', styleClass: 'row-menu-danger', command: () => this.confirmDelete(member) },
    ];
  }

  // ── Helpers ───────────────────────────────────────────
  /** Only a seat with a voice or an instrument has parts to choose from, unlike a conductor's. */
  protected playsParts(seat: { voiceId?: string | null; instrumentId?: string | null }): boolean {
    return !!seat.voiceId || !!seat.instrumentId;
  }

  /** "2., else 3.", or empty without a preference. */
  protected preferredLabel(member: EnsembleMembership): string {
    return preferredPartsLabel(member.preferredParts, this.t.t('ensembles.members.preferredPartElse'));
  }

  /** The model types `LocalDate` as `Date`; on the wire it is the `2027-03-31` string. */
  private untilPayload(date: Date | null): Date | undefined {
    // eslint-disable-next-line no-restricted-syntax -- the model types LocalDate as Date, the wire carries a 2027-03-31 string
    return date ? (toLocalDateString(date) as unknown as Date) : undefined;
  }

  /** "until 31.03.2027", or "ended 31.03.2027" once the seat no longer counts; empty when open-ended. */
  protected untilLabel(member: EnsembleMembership): string | null {
    const formatted = formatDate(member.activeUntil, this.t.formatLocale());
    if (!formatted) return null;
    return this.t.t(this.hasEnded(member) ? 'ensembles.members.ended' : 'ensembles.members.until', { date: formatted });
  }

  protected hasEnded(member: EnsembleMembership): boolean {
    const until = fromLocalDateString(member.activeUntil);
    return until !== null && toLocalDateString(until) < todayLocalDateString();
  }

  private loadMembers(): void {
    this.loading.set(true);
    this.api.listMembers(this.ensembleId()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (list) => {
        this.members.set(list);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
      },
    });
  }

  private loadVoices(): void {
    this.api.listVoices(this.ensembleId()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (list) => {
        this.voices.set(list);
      },
      error: () => {},
    });
  }
}
