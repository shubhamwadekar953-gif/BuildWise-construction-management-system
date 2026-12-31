import { HttpErrorResponse, HttpEvent, HttpHandler, HttpInterceptor, HttpRequest } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Router } from '@angular/router';
import { from, Observable, throwError } from 'rxjs';
import { catchError, finalize, switchMap } from 'rxjs/operators';
import { ApiError } from '../models';
import { AuthService, sessionRefused } from '../services/auth.service';
import { DataCacheService, IN_BACKGROUND } from '../services/data-cache.service';
import { LoadingService, ToastService } from '../services/ui.services';

const isSessionCall = (url: string) => /\/auth\/(login|refresh|logout|forgot-password|reset-password)$/.test(url);

@Injectable()
export class LoadingInterceptor implements HttpInterceptor {
  constructor(private loading: LoadingService) {}
  intercept(req: HttpRequest<unknown>, next: HttpHandler): Observable<HttpEvent<unknown>> {
    if (req.context.get(IN_BACKGROUND)) return next.handle(req);
    this.loading.start();
    return next.handle(req).pipe(finalize(() => this.loading.stop()));
  }
}

/** Reading marks, sign-in and calculations change nothing that a screen remembers. */
const changesNothing = (url: string) => /\/(auth|notifications|channels)\/|\/insights\//.test(url);

/** After the person saves something, no screen may show the state from before. */
@Injectable()
export class ChangeInterceptor implements HttpInterceptor {
  constructor(private cache: DataCacheService) {}
  intercept(req: HttpRequest<unknown>, next: HttpHandler): Observable<HttpEvent<unknown>> {
    if (req.method === 'GET' || changesNothing(req.url)) return next.handle(req);
    this.cache.clear();
    // Cleared again at the end: a list may have been loaded while the change was still on its way.
    return next.handle(req).pipe(finalize(() => this.cache.clear()));
  }
}

/** Adds the access token and transparently renews it once when it has expired. */
@Injectable()
export class AuthInterceptor implements HttpInterceptor {
  constructor(private auth: AuthService, private router: Router) {}

  private withToken(req: HttpRequest<unknown>): HttpRequest<unknown> {
    if (!req.url.startsWith('/api') || !this.auth.token || isSessionCall(req.url)) return req;
    const setHeaders: Record<string, string> = { Authorization: `Bearer ${this.auth.token}` };
    if (this.auth.companyOverride) setHeaders['X-Company-Id'] = this.auth.companyOverride;
    return req.clone({ setHeaders });
  }

  intercept(req: HttpRequest<unknown>, next: HttpHandler): Observable<HttpEvent<unknown>> {
    return next.handle(this.withToken(req)).pipe(catchError((err: HttpErrorResponse) => {
      if (err.status !== 401 || isSessionCall(req.url)) return throwError(() => err);
      return this.auth.refresh().pipe(
        catchError((e: ApiError) => {
          if (!sessionRefused(e)) return throwError(() => e); // the page stays, with everything typed into it
          void this.router.navigate(['/auth/login'], { queryParams: { returnUrl: this.router.url } });
          return throwError(() => err);
        }),
        switchMap(() => next.handle(this.withToken(req))),
      );
    }));
  }
}

/** Normalises every failure to ApiError. Validation problems stay with the form, everything else is announced. */
@Injectable()
export class ErrorInterceptor implements HttpInterceptor {
  constructor(private toast: ToastService) {}
  intercept(req: HttpRequest<unknown>, next: HttpHandler): Observable<HttpEvent<unknown>> {
    return next.handle(req).pipe(catchError((err: HttpErrorResponse) =>
      from(this.normalise(err)).pipe(switchMap((e) => {
        if (![401, 422].includes(e.status) && !isSessionCall(req.url)) this.toast.error(e.message);
        return throwError(() => e);
      }))));
  }
  private async normalise(err: HttpErrorResponse): Promise<ApiError> {
    let body = err.error;
    if (body instanceof Blob) { try { body = JSON.parse(await body.text()); } catch { body = null; } }
    const offline = err.status === 0 || err.status === 504;
    return { status: err.status, code: body?.code ?? 'NETWORK', message: offline ? 'Cannot reach the server. Check your connection and try again.' : body?.message ?? 'Something went wrong. Try again.', errors: body?.errors ?? [] };
  }
}
