import { HTTP_INTERCEPTORS, HttpClient } from '@angular/common/http';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot } from '@angular/router';
import { RouterTestingModule } from '@angular/router/testing';
import { MatSnackBarModule } from '@angular/material/snack-bar';
import { AuthGuard } from './guards/guards';
import { AuthInterceptor, ErrorInterceptor } from './interceptors/http.interceptors';
import { ApiError } from './models';
import { AuthService, matchPermission } from './services/auth.service';
import { ToastService } from './services/ui.services';

const user = (extra = {}) => ({ _id: 'u1', name: 'Asha', permissions: ['tasks:read', 'sites:*'], role: { name: 'PM', scope: 'assigned' }, company: { _id: 'c1', currency: 'INR' }, ...extra });

describe('session handling', () => {
  let http: HttpTestingController; let auth: AuthService; let client: HttpClient;
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule, RouterTestingModule, MatSnackBarModule],
      providers: [{ provide: HTTP_INTERCEPTORS, useClass: ErrorInterceptor, multi: true }, { provide: HTTP_INTERCEPTORS, useClass: AuthInterceptor, multi: true }],
    });
    http = TestBed.inject(HttpTestingController); auth = TestBed.inject(AuthService); client = TestBed.inject(HttpClient);
  });
  afterEach(() => http.verify());
  const signIn = (extra = {}) => { auth.login('a@b.c', 'secret').subscribe(); http.expectOne('/api/v1/auth/login').flush({ accessToken: 'first' }); http.expectOne('/api/v1/auth/me').flush(user(extra)); };

  it('matches exact, wildcard and full permissions', () => {
    expect(matchPermission(['tasks:read'], 'tasks:read')).toBeTrue();
    expect(matchPermission(['tasks:read'], 'tasks:update')).toBeFalse();
    expect(matchPermission(['tasks:*'], 'tasks:update')).toBeTrue();
    expect(matchPermission(['*'], 'users:delete')).toBeTrue();
  });

  it('keeps the access token out of browser storage', () => {
    signIn();
    expect(auth.token).toBe('first');
    expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toContain('first');
  });

  it('renews an expired token once for parallel requests and repeats them', () => {
    signIn();
    const got: unknown[] = [];
    client.get('/api/v1/tasks').subscribe((r) => got.push(r)); client.get('/api/v1/sites').subscribe((r) => got.push(r));
    const expired = { status: 401, statusText: 'Unauthorized' };
    http.expectOne('/api/v1/tasks').flush({}, expired); http.expectOne('/api/v1/sites').flush({}, expired);
    http.expectOne('/api/v1/auth/refresh').flush({ accessToken: 'second' });
    for (const url of ['/api/v1/tasks', '/api/v1/sites']) { const r = http.expectOne(url); expect(r.request.headers.get('Authorization')).toBe('Bearer second'); r.flush(url); }
    expect(got.length).toBe(2);
  });

  it('sends people to the login page when the session cannot be renewed', async () => {
    signIn();
    const go = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    const failed = new Promise<void>((done) => { client.get('/api/v1/tasks').subscribe({ error: () => done() }); });
    http.expectOne('/api/v1/tasks').flush({}, { status: 401, statusText: '' });
    http.expectOne('/api/v1/auth/refresh').flush({}, { status: 401, statusText: '' });
    await failed;
    expect(go).toHaveBeenCalled(); expect(auth.user).toBeNull();
  });

  it('keeps people signed in when the server cannot be reached during renewal', async () => {
    signIn();
    const go = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    const toast = spyOn(TestBed.inject(ToastService), 'error');
    const failed = new Promise<ApiError>((done) => { client.get('/api/v1/tasks').subscribe({ error: done }); });
    http.expectOne('/api/v1/tasks').flush({}, { status: 401, statusText: '' });
    http.expectOne('/api/v1/auth/refresh').flush({}, { status: 503, statusText: '' });
    expect((await failed).status).toBe(503);
    expect(go).not.toHaveBeenCalled(); expect(auth.user).not.toBeNull(); expect(toast).toHaveBeenCalled();
    // The next request renews the session as usual.
    client.get('/api/v1/tasks').subscribe();
    http.expectOne('/api/v1/tasks').flush({}, { status: 401, statusText: '' });
    http.expectOne('/api/v1/auth/refresh').flush({ accessToken: 'second' });
    http.expectOne('/api/v1/tasks').flush([]);
    expect(auth.token).toBe('second');
  });

  it('leaves validation problems to the form and announces other failures', async () => {
    const toast = spyOn(TestBed.inject(ToastService), 'error');
    const fail = (status: number, body: object) => new Promise<ApiError>((done) => { client.get('/api/v1/x').subscribe({ error: done }); http.expectOne('/api/v1/x').flush(body, { status, statusText: '' }); });
    const invalid = await fail(422, { message: 'Check the form', errors: [{ field: 'name', message: 'Required' }] });
    expect(invalid.errors[0]!.field).toBe('name'); expect(toast).not.toHaveBeenCalled();
    expect((await fail(409, { message: 'Already approved' })).message).toBe('Already approved');
    expect(toast).toHaveBeenCalledOnceWith('Already approved');
  });

  it('guards routes by session, permission and platform role', () => {
    const guard = TestBed.inject(AuthGuard);
    const visit = (data: object) => String(guard.canActivate({ data } as unknown as ActivatedRouteSnapshot, { url: '/tasks' } as RouterStateSnapshot));
    expect(visit({})).toBe('/auth/login?returnUrl=%2Ftasks');
    signIn();
    expect(visit({ permission: 'tasks:read' })).toBe('true');
    expect(visit({ permission: 'sites:delete' })).toBe('true');
    expect(visit({ permission: 'invoices:read' })).toBe('/forbidden');
    expect(visit({ superAdmin: true })).toBe('/forbidden');
  });
});
