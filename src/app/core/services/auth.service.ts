import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { BehaviorSubject, Observable, of, throwError, timer } from 'rxjs';
import { catchError, finalize, map, retry, shareReplay, switchMap, tap } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { ApiError, CurrentUser } from '../models';

const COMPANY_KEY = 'bw.company';

/** The server refused the session. Anything else (no connection, server restarting) says nothing about it. */
export const sessionRefused = (e: { status?: number }): boolean => e.status === 401 || e.status === 403;

export function matchPermission(granted: string[], needed: string): boolean {
  return granted.includes('*') || granted.includes(needed) || granted.includes(`${needed.split(':')[0]}:*`);
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly base = `${environment.apiUrl}/auth`;
  private readonly userSubject = new BehaviorSubject<CurrentUser | null>(null);
  readonly user$ = this.userSubject.asObservable();
  /** Kept in memory only, so injected scripts cannot read it from storage. */
  private accessToken: string | null = null;
  private refreshing$: Observable<string> | null = null;

  constructor(private http: HttpClient) {}

  get user(): CurrentUser | null { return this.userSubject.value; }
  get token(): string | null { return this.accessToken; }
  get currency(): string { return this.user?.company.currency ?? 'INR'; }
  get isClient(): boolean { return this.user?.role.scope === 'client'; }
  /** Platform operators can work inside another company. */
  get companyOverride(): string | null { return localStorage.getItem(COMPANY_KEY); }

  can(permission?: string | null): boolean { return !permission || (!!this.user && matchPermission(this.user.permissions, permission)); }

  /** Restores the session from the httpOnly refresh cookie on page load. */
  restore(): Observable<boolean> {
    return this.refresh().pipe(
      switchMap(() => this.loadUser()), map(() => true),
      // A server that is just restarting gets a moment before the sign-in page is shown.
      retry({ count: 2, delay: (e: ApiError) => (navigator.onLine && !sessionRefused(e) ? timer(1500) : throwError(() => e)) }),
      catchError(() => of(false)),
    );
  }

  login(email: string, password: string): Observable<CurrentUser> {
    localStorage.removeItem(COMPANY_KEY);
    return this.http.post<{ accessToken: string }>(`${this.base}/login`, { email, password }).pipe(tap((r) => (this.accessToken = r.accessToken)), switchMap(() => this.loadUser()));
  }

  /** Concurrent callers share a single refresh request. */
  refresh(): Observable<string> {
    this.refreshing$ ??= this.http.post<{ accessToken: string }>(`${this.base}/refresh`, {}).pipe(
      map((r) => (this.accessToken = r.accessToken)),
      catchError((e) => { if (sessionRefused(e)) this.clear(); return throwError(() => e); }),
      finalize(() => (this.refreshing$ = null)),
      shareReplay(1),
    );
    return this.refreshing$;
  }

  loadUser(): Observable<CurrentUser> { return this.http.get<CurrentUser>(`${this.base}/me`).pipe(tap((u) => this.userSubject.next(u))); }
  logout(): Observable<void> { return this.http.post<void>(`${this.base}/logout`, {}).pipe(catchError(() => of(undefined)), tap(() => { this.clear(); localStorage.removeItem(COMPANY_KEY); })); }
  changePassword(currentPassword: string, newPassword: string): Observable<void> {
    return this.http.post<{ accessToken: string }>(`${this.base}/change-password`, { currentPassword, newPassword }).pipe(tap((r) => (this.accessToken = r.accessToken)), map(() => undefined));
  }
  forgotPassword(email: string): Observable<void> { return this.http.post<void>(`${this.base}/forgot-password`, { email }); }
  resetPassword(token: string, password: string): Observable<void> { return this.http.post<void>(`${this.base}/reset-password`, { token, password }); }
  updateProfile(body: Partial<CurrentUser>): Observable<CurrentUser> { return this.http.patch(`${this.base}/me`, body).pipe(switchMap(() => this.loadUser())); }

  switchCompany(id: string | null): void {
    if (id && id !== this.user?.homeCompanyId) localStorage.setItem(COMPANY_KEY, id); else localStorage.removeItem(COMPANY_KEY);
    window.location.assign('/dashboard');
  }
  clear(): void { this.accessToken = null; if (this.userSubject.value) this.userSubject.next(null); }
}
