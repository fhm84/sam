import { Component, computed, DestroyRef, inject, ChangeDetectionStrategy } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MenuItem } from '@openng/optimus-ui/api';
import { AuthService } from '../../core/auth/auth.service';
import { AREA_ROLES } from '../../core/auth/roles';
import { MyAccessService } from '../../core/auth/my-access.service';
import { TranslationService } from '../../core/translation.service';
import { AppMenuitem } from './app-menuitem';

@Component({
  selector: 'app-menu',
  imports: [AppMenuitem],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ul class="layout-menu">
      @for (item of model(); track item.label) {
        @if (!item.separator) {
          <li app-menuitem [item]="item" [root]="true"></li>
        } @else {
          <li class="menu-separator"></li>
        }
      }
    </ul>
  `,
})
export class AppMenu {
  private readonly i18n = inject(TranslationService);
  private readonly auth = inject(AuthService);
  private readonly myAccess = inject(MyAccessService);

  constructor() {
    this.myAccess.load().pipe(takeUntilDestroyed(inject(DestroyRef))).subscribe();
  }

  protected readonly model = computed<MenuItem[]>(() => {
    // Depend on translation version so model rebuilds on locale change
    void this.i18n.version();
    return withRoles([
      {
        label: this.i18n.t('nav.main'),
        items: [
          // The archive browser, for those who read the whole archive; members reach sheets through collections
          {
            label: this.i18n.t('nav.sheets'),
            icon: 'pi pi-file',
            routerLink: ['/sheets'],
            music: true,
            when: this.myAccess.showsArchive(),
          },
          // Discovering pieces in the whole archive: for the same people as the sheets list
          {
            label: this.i18n.t('nav.explore'),
            icon: 'pi pi-compass',
            routerLink: ['/explore'],
            music: true,
            when: this.myAccess.showsArchive(),
          },
          {
            label: this.i18n.t('nav.collections'),
            icon: 'pi pi-folder',
            routerLink: ['/collections'],
            music: true,
          },
          {
            label: this.i18n.t('nav.uploads'),
            icon: 'pi pi-upload',
            routerLink: ['/uploads'],
            roles: AREA_ROLES.uploads,
          },
          { label: this.i18n.t('nav.members'), icon: 'pi pi-users', routerLink: ['/members'], music: true },
          // Composers and arrangers of the archive: for those who browse it
          {
            label: this.i18n.t('nav.persons'),
            icon: 'pi pi-user',
            routerLink: ['/persons'],
            music: true,
            when: this.myAccess.showsArchive(),
          },
          // Share links are created by the librarian, the admin and conductors
          {
            label: this.i18n.t('nav.shares'),
            icon: 'pi pi-share-alt',
            routerLink: ['/shares'],
            music: true,
            when: this.myAccess.managesCollections(),
          },
          {
            label: this.i18n.t('nav.myParts'),
            icon: 'pi pi-book',
            routerLink: ['/my-parts'],
            music: true,
          },
          // Without music access the music items are gone: offer what is theirs instead
          { label: this.i18n.t('nav.myData'), icon: 'pi pi-id-card', routerLink: ['/user/my-data'], music: false },
          {
            label: this.i18n.t('nav.myActivity'),
            icon: 'pi pi-history',
            routerLink: ['/user/my-activity'],
            music: false,
          },
        ],
      },
      {
        label: this.i18n.t('nav.admin.title'),
        items: [
          {
            label: this.i18n.t('nav.admin.ensembles'),
            icon: 'pi pi-users',
            routerLink: ['/admin/ensembles'],
            roles: AREA_ROLES.ensembles,
          },
          {
            label: this.i18n.t('nav.admin.instruments'),
            icon: 'pi pi-microphone',
            routerLink: ['/admin/instruments'],
            roles: AREA_ROLES.instruments,
          },
          {
            label: this.i18n.t('nav.admin.configuration'),
            icon: 'pi pi-wrench',
            routerLink: ['/admin/configuration'],
            roles: AREA_ROLES.configuration,
          },
          {
            label: this.i18n.t('nav.admin.eventLogs'),
            icon: 'pi pi-list',
            routerLink: ['/admin/event-logs'],
            roles: AREA_ROLES.eventLogs,
          },
        ],
      },
    ], (roles) => this.auth.hasAnyRole(roles), this.myAccess.noMusic());
  });
}

/**
 * A menu item that only users holding one of `roles` see; without `roles` everyone sees it. A
 * `music: true` item leads to the archive, which users without any music access (no seat) can't
 * use; a `music: false` item is shown only to them, in its place (for everyone else it is in the
 * user menu). Without `music`, the item doesn't depend on it. `when: false` drops an item for a
 * reason of its own (e.g. only those who can create share links see "Freigaben").
 */
export type RoleMenuItem = MenuItem & {
  roles?: readonly string[];
  music?: boolean;
  when?: boolean;
  items?: RoleMenuItem[];
};

/**
 * Drops items whose `roles` the user doesn't hold, `music` items that don't fit the user's music
 * access, and groups left without an item. Dropped, not marked invisible, so no empty list item
 * is rendered. The roles come from `AREA_ROLES`, like the route guard's; the server enforces the
 * roles themselves.
 */
export function withRoles(
  items: RoleMenuItem[],
  hasAnyRole: (roles: readonly string[]) => boolean,
  noMusic = false,
): MenuItem[] {
  return items.flatMap(({ roles, music, when, items: children, ...item }) => {
    if (when === false || (roles !== undefined && !hasAnyRole(roles)) || (music !== undefined && music === noMusic)) {
      return [];
    }
    if (!children) {
      return [item];
    }
    const kept = withRoles(children, hasAnyRole, noMusic);
    return kept.length > 0 ? [{ ...item, items: kept }] : [];
  });
}
