import { RoleMenuItem, withRoles } from './app-menu';

describe('withRoles', () => {
  const menu: RoleMenuItem[] = [
    {
      label: 'Main',
      items: [
        { label: 'Sheets', routerLink: ['/sheets'], music: true },
        { label: 'My data', routerLink: ['/user/my-data'] },
        { label: 'Activity', routerLink: ['/user/my-activity'], music: false },
        { label: 'Uploads', routerLink: ['/uploads'], roles: ['music_librarian', 'admin'] },
      ],
    },
    {
      label: 'Administration',
      items: [{ label: 'Event log', routerLink: ['/admin/event-logs'], roles: ['admin'] }],
    },
  ];

  const as = (...userRoles: string[]) =>
    withRoles(menu, (roles) => roles.some((r) => userRoles.includes(r)));
  const visibleLabels = (items: ReturnType<typeof as>) =>
    items.flatMap((group) =>
      group.visible === false ? [] : [group.label, ...(group.items ?? []).filter((i) => i.visible !== false).map((i) => i.label)],
    );

  it('hides the music items from a user without music access', () => {
    const items = withRoles(menu, () => false, true);

    expect(visibleLabels(items)).toEqual(['Main', 'My data', 'Activity']);
  });

  it('shows only unrestricted items, and hides empty groups, for a user without roles', () => {
    expect(visibleLabels(as())).toEqual(['Main', 'Sheets', 'My data']);
  });

  it('shows the librarian the write areas but not admin-only items', () => {
    expect(visibleLabels(as('music_librarian'))).toEqual(['Main', 'Sheets', 'My data', 'Uploads']);
  });

  it('shows the admin everything', () => {
    expect(visibleLabels(as('admin'))).toEqual(['Main', 'Sheets', 'My data', 'Uploads', 'Administration', 'Event log']);
  });

  it('drops hidden items instead of marking them invisible', () => {
    const main = as()[0];

    expect(main.items?.map((i) => i.label)).toEqual(['Sheets', 'My data']);
    expect(as()).toHaveLength(1);
  });

  it('drops an item whose when is false, and keeps it when true or unset', () => {
    const items = withRoles(
      [{ label: 'Group', items: [{ label: 'Hidden', when: false }, { label: 'Shown', when: true }, { label: 'Plain' }] }],
      () => true,
    );

    expect(items[0].items!.map((i) => i.label)).toEqual(['Shown', 'Plain']);
    expect(items[0].items![0]).not.toHaveProperty('when');
  });

  it('keeps an item’s own visible flag', () => {
    const items = withRoles([{ label: 'Beta', visible: false }], () => true);

    expect(items[0].visible).toBe(false);
  });

  it('does not pass the roles list on to the menu', () => {
    expect(as('admin')[0].items?.[1]).not.toHaveProperty('roles');
  });
});
