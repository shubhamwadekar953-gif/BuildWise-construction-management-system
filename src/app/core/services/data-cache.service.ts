import { HttpClient, HttpContext, HttpContextToken, HttpParams } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { concat, defer, EMPTY, Observable, of, throwError } from 'rxjs';
import { catchError, filter, finalize, share, tap } from 'rxjs/operators';
import { ApiError } from '../models';
import { AuthService } from './auth.service';

/** Marks a request that only checks whether what is on screen is still current, so no loading bar is shown. */
export const IN_BACKGROUND = new HttpContextToken<boolean>(() => false);

/** For this long an answer counts as current, unless something changed in the meantime. */
const FRESH_MS = 20_000;
const KEEP = 80;
interface Entry { value: unknown; text: string; at: number; stale: boolean; }

/**
 * Remembers what the screens loaded, so going back to a project or a list shows it at once.
 * - An answer younger than 20 seconds is used as it is; an older one is shown and checked in the background.
 * - Anything the person saves empties the memory. A change made by someone else marks it for a new check.
 * - It lives in memory only and is emptied when the session ends.
 */
@Injectable({ providedIn: 'root' })
export class DataCacheService {
  private readonly entries = new Map<string, Entry>();
  private readonly running = new Map<string, Observable<unknown>>();
  /** Raised when somebody changes something, and when the memory is emptied: answers asked for earlier are out of date. */
  private changes = 0;
  private resets = 0;
  constructor(private http: HttpClient, auth: AuthService) {
    let owner: string | null = null;
    auth.user$.subscribe((u) => { const next = u ? `${u._id}|${u.company._id}|${u.permissions.join()}` : null; if (next !== owner) { owner = next; this.clear(); } });
  }

  /** Emits what is known, then the current answer if it is different. Completes after that. */
  watch<T>(url: string, params: HttpParams): Observable<T> {
    return defer(() => {
      const key = `${url}?${params}`; const hit = this.entries.get(key);
      if (!hit) return this.fetch<T>(key, url, params, false);
      this.entries.delete(key); this.entries.set(key, hit); // most recently used last
      const known$ = of(hit.value as T);
      if (!hit.stale && Date.now() - hit.at < FRESH_MS) return known$;
      return concat(known$, this.fetch<T>(key, url, params, true).pipe(
        filter(() => this.entries.get(key)?.text !== hit.text),
        // Without a connection the known data stays on screen. Any other refusal concerns the record itself.
        catchError((e: ApiError) => (e.status === 0 || e.status >= 500 ? EMPTY : throwError(() => e)))));
    });
  }

  /** A record that a list on another screen already loaded: enough to draw its heading while the rest arrives. */
  known<T extends { _id: string }>(id: string, listUrl: string): T | null {
    for (const [key, e] of Array.from(this.entries).reverse()) {
      if (!key.startsWith(`${listUrl}?`)) continue;
      const row = (e.value as { items?: T[] }).items?.find((x) => x._id === id);
      if (row) return row;
    }
    return null;
  }

  /** Somebody else changed something: show what is known, but ask again. */
  expire(): void { this.changes++; this.entries.forEach((e) => (e.stale = true)); this.running.clear(); }
  /** The person changed something: never show the state from before. */
  clear(): void { this.resets++; this.entries.clear(); this.running.clear(); }

  private fetch<T>(key: string, url: string, params: HttpParams, background: boolean): Observable<T> {
    const running = this.running.get(key);
    if (running) return running as Observable<T>;
    const [changes, resets] = [this.changes, this.resets];
    const request: Observable<T> = this.http.get<T>(url, { params, context: new HttpContext().set(IN_BACKGROUND, background) }).pipe(
      tap({ next: (value) => { if (resets === this.resets) this.store(key, value, changes !== this.changes); }, error: (e: ApiError) => { if (e.status !== 0 && e.status < 500) this.entries.delete(key); } }),
      finalize(() => { if (this.running.get(key) === request) this.running.delete(key); }),
      share(),
    );
    this.running.set(key, request);
    return request;
  }
  private store(key: string, value: unknown, stale: boolean): void {
    this.entries.delete(key);
    this.entries.set(key, { value, text: JSON.stringify(value), at: Date.now(), stale });
    if (this.entries.size > KEEP) this.entries.delete(this.entries.keys().next().value!);
  }
}
