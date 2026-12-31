import { Injectable } from '@angular/core';
import { PreloadingStrategy, Route } from '@angular/router';
import { EMPTY, from, Observable } from 'rxjs';
import { switchMap } from 'rxjs/operators';
import { AuthService } from './auth.service';

type Connection = { saveData?: boolean; effectiveType?: string };
const idle = (): Promise<void> => new Promise((done) => ('requestIdleCallback' in window ? window.requestIdleCallback(() => done()) : window.setTimeout(done, 200)));

/**
 * Fetches the code of the other modules once the browser has nothing to do, so the first click on them does not wait.
 * One file at a time, only modules the person may open, and not on a slow or metered connection.
 */
@Injectable({ providedIn: 'root' })
export class RoutePreloader implements PreloadingStrategy {
  private readonly asked = new Set<Route>();
  private queue: Promise<unknown> = Promise.resolve();
  constructor(private auth: AuthService) {}

  preload(route: Route, load: () => Observable<unknown>): Observable<unknown> {
    const line = (navigator as unknown as { connection?: Connection }).connection;
    const user = this.auth.user;
    if (!user || this.asked.has(route) || route.path === 'auth' || line?.saveData || /2g/.test(line?.effectiveType ?? '')) return EMPTY;
    if (!this.auth.can(route.data?.['permission']) || (route.data?.['superAdmin'] && !user.isSuperAdmin)) return EMPTY;
    this.asked.add(route);
    const turn = this.queue.then(idle);
    let finished!: () => void;
    this.queue = turn.then(() => new Promise<void>((done) => (finished = done)));
    return from(turn).pipe(switchMap(() => new Observable<unknown>((out) => load().subscribe({
      next: (v) => out.next(v),
      // A file that could not be fetched is asked for again when the person opens the module.
      error: () => { finished(); out.complete(); }, complete: () => { finished(); out.complete(); },
    }))));
  }
}
