import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Select } from '@openng/optimus-ui/select';
import { TableModule } from '@openng/optimus-ui/table';
import { Dialog } from '@openng/optimus-ui/dialog';
import { Button } from '@openng/optimus-ui/button';
import { Tooltip } from '@openng/optimus-ui/tooltip';
import { Tag } from '@openng/optimus-ui/tag';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { MembersApiService } from '../../core/api';
import { AuthService } from '../../core/auth/auth.service';
import { Member, MemberFilterRequest, MembershipStatus } from '../../model/datamodels';
import { BaseCrudList } from '../../shared/base/base-crud-list';
import { CrudApi } from '../../shared/base/crud-api.interface';
import { RowActions } from '../../shared/components/row-actions/row-actions';
import { MemberForm } from './member-form';
import { PageHeader } from '../../shared/components/page-header/page-header';
import { SearchInput } from '../../shared/components/search-input/search-input';

@Component({
  selector: 'app-members',
  imports: [
    PageHeader,
    SearchInput,
    TableModule,
    Dialog,
    RowActions,
    Button,
    Tooltip,
    TranslatePipe,
    MemberForm,
    FormsModule,
    Select,
    Tag,
  ],
  templateUrl: './members.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Members extends BaseCrudList<Member, MemberFilterRequest> {
  api: CrudApi<Member, MemberFilterRequest> = inject(MembersApiService);
  protected readonly auth = inject(AuthService);
  translationPrefix = 'members';
  getItemId = (m: Member) => m.id!;
  getItemName = (m: Member) => m.name;
  buildFilter = (): MemberFilterRequest => ({
    page: this.currentPage(),
    size: this.rows(),
    name: this.nameFilter || undefined,
    status: this.statusFilter() ?? undefined,
  });

  protected readonly statusFilter = signal<MembershipStatus | null>(null);

  protected readonly statusOptions = computed(() =>
    (['ACTIVE', 'PAUSED', 'FORMER'] as MembershipStatus[]).map((s) => ({
      label: this.t.t(`members.status.${s}`),
      value: s,
    })),
  );

  protected onStatusFilter(status: MembershipStatus | null): void {
    this.statusFilter.set(status);
    this.currentPage.set(0);
    this.loadData();
  }
}
