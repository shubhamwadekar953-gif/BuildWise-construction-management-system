import { HTTP_INTERCEPTORS, HttpClient } from '@angular/common/http';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ChangeInterceptor, LoadingInterceptor } from './interceptors/http.interceptors';
import { ApiService } from './services/api.service';
import { AuthService } from './services/auth.service';
import { DataCacheService } from './services/data-cache.service';
import { LoadingService } from './services/ui.services';

const user = (id: string) => ({ _id: id, name: 'Asha', permissions: ['*'], role: { name: 'PM', scope: 'all' }, company: { _id: 'c1' } });

describe('remembered data', () => {
  let http: HttpTestingController; let api: ApiService; let cache: DataCacheService;
  const url = '/api/v1/projects/p1';
  const seen = (path = 'projects/p1'): unknown[] => { const out: unknown[] = []; api.watch(path).subscribe({ next: (v) => out.push(v.name), error: (e) => out.push(e.status), complete: () => out.push('.') }); return out; };
  const signIn = (id = 'u1') => { TestBed.inject(AuthService).login('a@b.c', 'x').subscribe(); http.expectOne('/api/v1/auth/login').flush({ accessToken: 't' }); http.expectOne('/api/v1/auth/me').flush(user(id)); };
  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule], providers: [LoadingInterceptor, ChangeInterceptor].map((useClass) => ({ provide: HTTP_INTERCEPTORS, useClass, multi: true })) });
    http = TestBed.inject(HttpTestingController); api = TestBed.inject(ApiService); cache = TestBed.inject(DataCacheService);
    jasmine.clock().install(); jasmine.clock().mockDate(new Date('2026-01-01')); signIn();
  });
  afterEach(() => { jasmine.clock().uninstall(); http.verify(); });

  it('asks once for screens that need the same data at the same time, and not again right after', () => {
    const [a, b] = [seen(), seen()];
    http.expectOne(url).flush({ name: 'Tower' });
    expect(a).toEqual(['Tower', '.']); expect(b).toEqual(['Tower', '.']);
    expect(seen()).toEqual(['Tower', '.']);
    http.expectNone(url);
  });

  it('shows older data at once, checks it without a loading bar, and reports only a real difference', () => {
    seen(); http.expectOne(url).flush({ name: 'Tower' });
    const busy: boolean[] = []; TestBed.inject(LoadingService).active$.subscribe((v) => busy.push(v));
    jasmine.clock().tick(21_000);
    const same = seen(); expect(same).toEqual(['Tower']); http.expectOne(url).flush({ name: 'Tower' }); expect(same).toEqual(['Tower', '.']);
    jasmine.clock().tick(21_000);
    const other = seen(); http.expectOne(url).flush({ name: 'Tower B' }); expect(other).toEqual(['Tower', 'Tower B', '.']);
    expect(busy).toEqual([false]);
  });

  it('never shows the state from before a change the person made', () => {
    seen(); http.expectOne(url).flush({ name: 'Old' });
    TestBed.inject(HttpClient).patch(url, {}).subscribe();
    const during = seen(); // asked while the change is on its way, so the answer may be out of date
    const save = http.expectOne((r) => r.method === 'PATCH'); http.expectOne((r) => r.method === 'GET').flush({ name: 'Old' });
    save.flush({}); expect(during).toEqual(['Old', '.']);
    const after = seen(); expect(after).toEqual([]); http.expectOne(url).flush({ name: 'New' }); expect(after).toEqual(['New', '.']);
  });

  it('checks again when somebody else changed something, also when the question was already on its way', () => {
    const first = seen(); cache.expire(); const second = seen();
    const [a, b] = http.match(url); a!.flush({ name: 'Old' }); b!.flush({ name: 'New' });
    expect(first).toEqual(['Old', '.']); expect(second).toEqual(['New', '.']);
    cache.expire(); expect(seen()).toEqual(['New']); http.expectOne(url).flush({ name: 'New' });
  });

  it('keeps known data without a connection, but not for a record that is gone', () => {
    seen(); http.expectOne(url).flush({ name: 'Tower' }); jasmine.clock().tick(21_000);
    const offline = seen(); http.expectOne(url).flush(null, { status: 503, statusText: '' }); expect(offline).toEqual(['Tower', '.']);
    const gone = seen(); http.expectOne(url).flush(null, { status: 404, statusText: '' }); expect(gone).toEqual(['Tower', 404]);
    expect(seen()).toEqual([]); http.expectOne(url).flush({ name: 'Back' });
  });

  it('forgets everything when somebody else signs in, including answers that arrive late', () => {
    seen(); http.expectOne(url).flush({ name: 'Secret' });
    const late = seen('projects/p2'); TestBed.inject(AuthService).clear();
    http.expectOne('/api/v1/projects/p2').flush({ name: 'Secret 2' }); expect(late.length).toBe(2);
    signIn('u2');
    for (const p of ['p1', 'p2']) { expect(seen(`projects/${p}`)).toEqual([]); http.expectOne(`/api/v1/projects/${p}`).flush({ name: 'x' }); }
  });

  it('finds the row of a list for a record that is about to open', () => {
    api.watchList('projects', { page: 1 }).subscribe(); http.expectOne('/api/v1/projects?page=1').flush({ items: [{ _id: 'p9', name: 'Bridge' }] });
    expect(api.known('projects', 'p9').name).toBe('Bridge'); expect(api.known('projects', 'p1')).toBeNull(); expect(api.known('tasks', 'p9')).toBeNull();
  });
});
