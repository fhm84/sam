import { Routes } from '@angular/router';
import { AppLayout } from './layout/component/app-layout';
import { authGuard } from './core/auth/auth.guard';
import { roleGuard } from './core/auth/role.guard';
import { musicGuard } from './core/auth/music.guard';
import { AREA_ROLES } from './core/auth/roles';

export const routes: Routes = [
  {
    path: 'share/:token',
    loadComponent: () =>
      import('./features/public-share/public-share-page').then((m) => m.PublicSharePage),
  },
  {
    path: '',
    component: AppLayout,
    canActivate: [authGuard],
    children: [
      {
        path: 'sheets',
        canMatch: [musicGuard],
        loadChildren: () =>
          import('./features/sheets/sheets.routes').then((m) => m.SHEETS_ROUTES),
      },
      {
        // Next to the sheets list, not under /sheets: the menu marks /sheets active for every path below it
        path: 'explore',
        canMatch: [musicGuard],
        loadComponent: () => import('./features/sheets/explore/explore-page').then((m) => m.ExplorePage),
      },
      {
        path: 'collections',
        canMatch: [musicGuard],
        loadChildren: () =>
          import('./features/collections/collections.routes').then((m) => m.COLLECTIONS_ROUTES),
      },
      {
        path: 'uploads',
        canMatch: [roleGuard(AREA_ROLES.uploads)],
        loadChildren: () =>
          import('./features/uploads/uploads.routes').then((m) => m.UPLOADS_ROUTES),
      },
      {
        path: 'shares',
        canMatch: [musicGuard],
        loadChildren: () =>
          import('./features/shares/shares.routes').then((m) => m.SHARES_ROUTES),
      },
      {
        path: 'my-parts',
        canMatch: [musicGuard],
        loadChildren: () =>
          import('./features/my-parts/my-parts.routes').then((m) => m.MY_PARTS_ROUTES),
      },
      {
        path: 'members',
        canMatch: [musicGuard],
        loadChildren: () =>
          import('./features/members/members.routes').then((m) => m.MEMBERS_ROUTES),
      },
      {
        path: 'persons',
        canMatch: [musicGuard],
        loadChildren: () =>
          import('./features/persons/persons.routes').then((m) => m.PERSONS_ROUTES),
      },
      {
        path: 'admin/ensembles',
        canMatch: [roleGuard(AREA_ROLES.ensembles)],
        loadChildren: () =>
          import('./features/ensembles/ensembles.routes').then((m) => m.ENSEMBLES_ROUTES),
      },
      {
        path: 'admin/instruments',
        canMatch: [roleGuard(AREA_ROLES.instruments)],
        loadChildren: () =>
          import('./features/instruments/instruments.routes').then((m) => m.INSTRUMENTS_ROUTES),
      },
      {
        path: 'admin/configuration',
        canMatch: [roleGuard(AREA_ROLES.configuration)],
        loadChildren: () =>
          import('./features/configuration/configuration.routes').then(
            (m) => m.CONFIGURATION_ROUTES,
          ),
      },
      {
        path: 'admin/event-logs',
        canMatch: [roleGuard(AREA_ROLES.eventLogs)],
        loadChildren: () =>
          import('./features/event-logs/event-logs.routes').then((m) => m.EVENT_LOGS_ROUTES),
      },
      {
        path: 'user/my-data',
        loadChildren: () => import('./features/my-data/my-data.routes').then((m) => m.MY_DATA_ROUTES),
      },
      {
        path: 'user/my-activity',
        loadChildren: () =>
          import('./features/my-activity/my-activity.routes').then((m) => m.MY_ACTIVITY_ROUTES),
      },
      {
        path: 'user/preferences',
        loadChildren: () =>
          import('./features/user-preferences/user-preferences.routes').then(
            (m) => m.USER_PREFERENCES_ROUTES,
          ),
      },
      {
        path: '',
        pathMatch: 'full',
        loadChildren: () => import('./features/home/home.routes').then((m) => m.HOME_ROUTES),
      },
    ],
  },
];
