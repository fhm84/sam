import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { of, Subject } from 'rxjs';
import { DocumentsApiService } from '../../core/api/documents-api.service';
import { HomeApiService } from '../../core/api/home-api.service';
import { DocumentUploadQueue } from '../../core/document-upload-queue';
import { EnsemblesApiService } from '../../core/api/ensembles-api.service';
import { CollectionsApiService } from '../../core/api/collections-api.service';
import { MyAccessService } from '../../core/auth/my-access.service';
import { provideAuthStub } from '../../core/auth/auth.testing';
import { Roles } from '../../core/auth/roles';
import { TranslationService } from '../../core/translation.service';
import { MyAccess, MyCollection, NextConcert } from '../../model/datamodels';
import { Home } from './home';

const collection = (id: string, trial = false, newPieceCount = 0): MyCollection => ({
  collection: { id, name: id } as any,
  ensembleName: 'Band',
  trial,
  pieceCount: 3,
  newPieceCount,
});

describe('Home (rendered per role)', () => {
  const listItems = vi.fn(() => of({ data: [] }));
  const coverageCounts = vi.fn((_id: string) => of({ total: 0 }));
  const inboxStats = vi.fn(() => of({ unassignedDocuments: 0, newSheets: 0 }));
  beforeEach(() => [coverageCounts, inboxStats].forEach((mock) => mock.mockClear()));
  beforeAll(() => {
    // The tabs observe their size; the test DOM has no ResizeObserver
    globalThis.ResizeObserver ??= class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    } as unknown as typeof ResizeObserver;
  });
  function render(
    roles: string[],
    access: Partial<MyAccess> | null = { wholeArchive: true, activeSeat: false },
    myCollections: MyCollection[] = [],
    conductor = false,
    nextConcert: NextConcert | null = null,
    tab?: string,
  ): HTMLElement {
    const accessSignal = signal(access as MyAccess | null);
    TestBed.configureTestingModule({
      imports: [Home],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        { provide: ActivatedRoute, useValue: { queryParamMap: of(convertToParamMap(tab ? { tab } : {})) } },
        provideAuthStub(roles),
        {
          provide: MyAccessService,
          useValue: {
            access: accessSignal,
            noMusic: signal(access !== null && !access.wholeArchive && !access.activeSeat),
            isConductor: signal(conductor),
            managesCollections: signal(conductor || roles.some((role) => role === Roles.MUSIC_LIBRARIAN || role === Roles.ADMIN)),
            conductorOf: signal(new Set(conductor ? ['band'] : [])),
            hasOwnParts: signal(false),
            showsArchive: signal(access?.wholeArchive ?? true),
            load: () => of(access),
          },
        },
        { provide: CollectionsApiService, useValue: { myCollections: () => of(myCollections), nextConcert: () => of(nextConcert), listItems } },
        {
          provide: EnsemblesApiService,
          useValue: {
            find: () => of({ data: [{ id: 'other' }, { id: 'band' }] }),
            coverageCounts,
            coverageGaps: () => of([]),
            coverageRecommendations: () => of([]),
            nearCompleteSheets: () => of({ data: [], totalCount: 0 }),
          },
        },
        { provide: HomeApiService, useValue: { inboxStats, activity: () => of([]) } },
        { provide: DocumentsApiService, useValue: { forTopLevel: () => '/api/documents' } },
        { provide: DocumentUploadQueue, useValue: { finished: new Subject(), uploadsTo: () => [] } },
        { provide: TranslationService, useValue: { t: (k: string) => k, formatLocale: () => 'de-DE' } },
      ],
    });
    const fixture = TestBed.createComponent(Home);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  function linksOf(element: HTMLElement): string[] {
    const anchors = element.querySelectorAll('a[href]') as NodeListOf<HTMLAnchorElement>;
    return Array.from(anchors, (a) => a.getAttribute('href') ?? '');
  }

  const areaLinks = (element: HTMLElement) => element.querySelector('[data-testid="home-links"]');

  it('links the reading areas for a login that reads the archive without a seat', () => {
    const links = linksOf(render([]));

    expect(links).toEqual(['/sheets', '/collections', '/members']);
  });

  it('links them as well when the access could not be loaded', () => {
    expect(areaLinks(render([], null))).not.toBeNull();
  });

  it('leaves the areas to the menu for a member and a conductor, whose page has its own content', () => {
    expect(areaLinks(render([], { wholeArchive: true, activeSeat: true }))).toBeNull();

    TestBed.resetTestingModule();
    expect(areaLinks(render([], { wholeArchive: true, activeSeat: true }, [], true))).toBeNull();
  });

  it('shows a login without a seat only the way to their own data', () => {
    const links = linksOf(render([], { wholeArchive: false, activeSeat: false }));

    expect(links).toEqual(['/user/my-data']);
  });

  it.each([Roles.MUSIC_LIBRARIAN, Roles.ADMIN])('shows the %s the inbox, not the links the menu has too', (role) => {
    const element = render([role]);

    expect(element.querySelector('app-inbox')).not.toBeNull();
    expect(element.querySelector('app-ensemble-coverage')).toBeNull();
    expect(coverageCounts).not.toHaveBeenCalled();
    expect(linksOf(element)).not.toContain('/members');
  });

  it('opens the tab named in the address, and puts the one picked there', () => {
    const element = render([Roles.MUSIC_LIBRARIAN], undefined, [], false, null, 'ensemble');
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    expect(element.querySelector('app-inbox')).toBeNull();
    expect(element.querySelector('app-ensemble-coverage')).not.toBeNull();

    element.querySelectorAll<HTMLElement>('[role="tab"]')[0].click();
    expect(navigate.mock.lastCall![1]).toMatchObject({ queryParams: { tab: null } });
  });

  it('shows a musician and a conductor no tabs', () => {
    expect(render([]).querySelector('[role="tab"]')).toBeNull();
    TestBed.resetTestingModule();

    expect(render([], { wholeArchive: true, activeSeat: true }, [], true).querySelector('[role="tab"]')).toBeNull();
    expect(inboxStats).not.toHaveBeenCalled();
  });

  it('gives a member with a seat their collections, the trial collection and My Parts, without the archive browser', () => {
    const element = render([], { wholeArchive: false, activeSeat: true }, [
      collection('concert'),
      collection('trial', true, 2),
      collection('repertoire'),
    ]);

    expect(element.querySelector('[data-testid="home-for-you"]')).not.toBeNull();
    const trials = element.querySelectorAll('[data-testid="home-trial"]');
    expect(trials).toHaveLength(1);
    expect(trials[0].getAttribute('href')).toBe('/collections/trial');
    expect(trials[0].textContent).toContain('2');
    const mine = Array.from(element.querySelectorAll('[data-testid="home-collection"]'), (a) => a.getAttribute('href'));
    expect(mine).toEqual(['/collections/concert', '/collections/repertoire']);
    expect(element.querySelector('[data-testid="home-my-parts"]')?.getAttribute('href')).toBe('/my-parts');
    expect(linksOf(element)).not.toContain('/sheets');
  });

  it('says so when nothing is released to the member yet', () => {
    const element = render([], { wholeArchive: false, activeSeat: true }, []);

    expect(element.querySelector('[data-testid="home-no-collections"]')).not.toBeNull();
  });

  it('shows no personal section without a seat', () => {
    const element = render([Roles.MUSIC_LIBRARIAN]);

    expect(element.querySelector('[data-testid="home-for-you"]')).toBeNull();
  });

  const concert = (id: string) => ({ collection: { id, name: id, date: '2030-03-14' as any }, pieceCount: 3 }) as NextConcert;

  it('puts the next concert with its programme on top for a member, and lists it only there', () => {
    const element = render(
      [], { wholeArchive: false, activeSeat: true }, [collection('concert'), collection('repertoire')], false, concert('concert'),
    );

    expect(element.querySelector('[data-testid="home-next-concert"]')).not.toBeNull();
    expect(listItems).toHaveBeenCalledWith('concert');
    const mine = Array.from(element.querySelectorAll('[data-testid="home-collection"]'), (a) => a.getAttribute('href'));
    expect(mine).toEqual(['/collections/repertoire']);
  });

  it('says nothing about missing collections when the next concert is the only one', () => {
    const element = render([], { wholeArchive: false, activeSeat: true }, [collection('concert')], false, concert('concert'));

    expect(element.querySelector('[data-testid="home-no-collections"]')).toBeNull();
  });

  it('shows a member no coverage, a conductor that of their ensemble', () => {
    expect(render([], { wholeArchive: false, activeSeat: true }).querySelector('[data-testid="home-coverage"]')).toBeNull();
    expect(coverageCounts).not.toHaveBeenCalled();

    TestBed.resetTestingModule();
    expect(render([], { wholeArchive: true, activeSeat: true }, [], true).querySelector('[data-testid="home-coverage"]')).not.toBeNull();
    expect(coverageCounts.mock.calls).toEqual([['band']]);
  });

  it('starts the coverage with the ensemble of the next concert', () => {
    const next = concert('concert');
    next.collection!.ensembleId = 'band';
    render([Roles.MUSIC_LIBRARIAN], undefined, [], false, next, 'ensemble');

    expect(coverageCounts.mock.calls).toEqual([['band']]);
  });

  it('shows the librarian without a seat the next concert, but not its programme', () => {
    listItems.mockClear();
    const element = render([Roles.MUSIC_LIBRARIAN], undefined, [], false, concert('concert'));

    expect(element.querySelector('[data-testid="home-next-concert"]')).not.toBeNull();
    expect(listItems).not.toHaveBeenCalled();
  });
});
