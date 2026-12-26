import { Routes } from '@angular/router';
import { roleGuard } from '../../core/auth/role.guard';
import { AREA_ROLES } from '../../core/auth/roles';
import { unsavedChangesGuard } from '../../core/unsaved-changes';
import { Sheets } from './sheets';
import { SheetFormPage } from './sheet-form-page';
import { SheetDetailPage } from './sheet-detail-page';

const form = {
  component: SheetFormPage,
  canMatch: [roleGuard(AREA_ROLES.sheetForms)],
  canDeactivate: [unsavedChangesGuard],
};

export const SHEETS_ROUTES: Routes = [
  { path: '', component: Sheets },
  { path: 'new', ...form },
  { path: ':id', component: SheetDetailPage },
  { path: ':id/edit', ...form },
];
