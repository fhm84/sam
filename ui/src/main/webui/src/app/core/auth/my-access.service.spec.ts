import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { MyAccessService } from './my-access.service';
import { provideAuthStub } from './auth.testing';

describe('MyAccessService', () => {
  let service: MyAccessService;
  let http: HttpTestingController;

  beforeEach(() => {
    // A login without a write role: conducting decides whether they manage collections
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideAuthStub([])] });
    service = TestBed.inject(MyAccessService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  function loadWith(body: object | null, failed = false): void {
    service.load().subscribe();
    const request = http.expectOne('/api/me/access');
    if (failed) {
      request.flush('down', { status: 502, statusText: 'Bad Gateway' });
    } else {
      request.flush(body);
    }
  }

  it('has no music without a seat and without the whole archive', () => {
    loadWith({ wholeArchive: false, activeSeat: false });
    expect(service.noMusic()).toBe(true);
  });

  it('has music with a seat', () => {
    loadWith({ wholeArchive: false, activeSeat: true });
    expect(service.noMusic()).toBe(false);
  });

  it('has music with the whole archive, seat or not', () => {
    loadWith({ wholeArchive: true, activeSeat: false });
    expect(service.noMusic()).toBe(false);
  });

  it('shows the full UI when the access can\'t be loaded: the server enforces it anyway', () => {
    loadWith(null, true);
    expect(service.noMusic()).toBe(false);
  });

  it('asks the server only once', () => {
    loadWith({ wholeArchive: true, activeSeat: true });
    service.load().subscribe();
    http.expectNone('/api/me/access');
  });

  it('asks again after a failed load (the route guards run before the login)', () => {
    loadWith(null, true);
    loadWith({ wholeArchive: false, activeSeat: false });
    expect(service.noMusic()).toBe(true);
  });

  it('offers the archive browser until loaded, and then only to those who read the whole archive', () => {
    expect(service.showsArchive()).toBe(true);
    loadWith({ wholeArchive: false, activeSeat: true });
    expect(service.showsArchive()).toBe(false);
  });

  it('lets conductors manage collections, not plain members', () => {
    loadWith({ wholeArchive: false, activeSeat: true, conductorOf: [] });
    expect(service.managesCollections()).toBe(false);
  });

  it('lets a conductor manage collections without a write role', () => {
    loadWith({ wholeArchive: true, activeSeat: true, conductorOf: ['ensemble-1'] });
    expect(service.managesCollections()).toBe(true);
  });

  it('offers a plain member without a part of their own the full export', () => {
    loadWith({ wholeArchive: false, activeSeat: true, conductorOf: [], ownInstrumentIds: [] });
    expect(service.showsFullExport()).toBe(true);
  });

  it('leaves the full export out for a plain member who plays', () => {
    loadWith({ wholeArchive: false, activeSeat: true, conductorOf: [], ownInstrumentIds: ['TRUMPET'] });
    expect(service.showsFullExport()).toBe(false);
  });

  it('offers a conductor who plays the full export', () => {
    loadWith({ wholeArchive: false, activeSeat: true, conductorOf: ['ensemble-1'], ownInstrumentIds: ['TRUMPET'] });
    expect(service.showsFullExport()).toBe(true);
  });
});
