import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, UrlTree, provideRouter } from '@angular/router';
import { Observable, firstValueFrom, of } from 'rxjs';
import { musicGuard } from './music.guard';
import { MyAccessService } from './my-access.service';

describe('musicGuard', () => {
  function run(noMusic: boolean): Promise<boolean | UrlTree> {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: MyAccessService, useValue: { load: () => of(null), noMusic: signal(noMusic) } },
      ],
    });
    const guard = musicGuard as unknown as () => Observable<boolean | UrlTree>;
    const result = TestBed.runInInjectionContext(() => guard());
    return firstValueFrom(result);
  }

  it('lets users with music access through', async () => {
    expect(await run(false)).toBe(true);
  });

  it('sends users without music access home', async () => {
    const result = await run(true);
    expect(TestBed.inject(Router).serializeUrl(result as UrlTree)).toBe('/');
  });
});
