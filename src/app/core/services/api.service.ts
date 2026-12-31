import { HttpClient, HttpParams, HttpResponse } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { map, tap } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { Page, Rec, Stats } from '../models';
import { DataCacheService } from './data-cache.service';

export type Query = Record<string, string | number | boolean | null | undefined>;

@Injectable({ providedIn: 'root' })
export class ApiService {
  constructor(private http: HttpClient, private cache: DataCacheService) {}

  private url = (path: string) => `${environment.apiUrl}/${path}`;
  private params(q: Query = {}): HttpParams {
    let p = new HttpParams();
    for (const [k, v] of Object.entries(q)) if (v !== null && v !== undefined && v !== '') p = p.set(k, String(v));
    return p;
  }

  get<T = Rec>(path: string, query?: Query): Observable<T> { return this.http.get<T>(this.url(path), { params: this.params(query) }); }
  /** For screens: what was loaded before appears at once and is updated when it changed. Emits once or twice, then completes. */
  watch<T = Rec>(path: string, query?: Query): Observable<T> { return this.cache.watch<T>(this.url(path), this.params(query)); }
  /** The row a list already loaded for this record, if any. */
  known(resource: string, id: string): Rec { return this.cache.known(id, this.url(resource)); }
  post<T = Rec>(path: string, body: unknown = {}): Observable<T> { return this.http.post<T>(this.url(path), body); }
  patch<T = Rec>(path: string, body: unknown): Observable<T> { return this.http.patch<T>(this.url(path), body); }
  put<T = Rec>(path: string, body: unknown): Observable<T> { return this.http.put<T>(this.url(path), body); }
  delete(path: string): Observable<void> { return this.http.delete<void>(this.url(path)); }

  list(resource: string, query?: Query): Observable<Page> { return this.get<Page>(resource, query); }
  watchList(resource: string, query?: Query): Observable<Page> { return this.watch<Page>(resource, query); }
  watchStats(resource: string, query?: Query): Observable<Stats> { return this.watch<Stats>(`${resource}/stats`, query); }
  stats(resource: string, query?: Query): Observable<Stats> { return this.get<Stats>(`${resource}/stats`, query); }
  transition(resource: string, id: string, name: string, body: Rec = {}): Observable<Rec> { return this.post(`${resource}/${id}/transitions/${name}`, body); }

  upload(file: File, path = 'files', fields: Record<string, string> = {}): Observable<Rec> {
    const form = new FormData();
    for (const [k, v] of Object.entries(fields)) form.append(k, v);
    form.append('file', file);
    return this.http.post<Rec>(this.url(path), form);
  }
  blob(path: string, query?: Query): Observable<Blob> { return this.http.get(this.url(path), { params: this.params(query), responseType: 'blob' }); }

  /** Files are fetched with the bearer token, then handed to the browser as a download. */
  download(path: string, query?: Query, fallbackName = 'download'): Observable<void> {
    return this.http.get(this.url(path), { params: this.params(query), responseType: 'blob', observe: 'response' }).pipe(
      tap((r) => this.save(r, fallbackName)), map(() => undefined));
  }
  private save(r: HttpResponse<Blob>, fallback: string): void {
    const header = r.headers.get('Content-Disposition') ?? '';
    const name = /filename\*=UTF-8''([^;]+)/.exec(header)?.[1] ?? /filename="([^"]+)"/.exec(header)?.[1];
    const url = URL.createObjectURL(r.body!);
    const a = document.createElement('a');
    a.href = url;
    a.download = name ? decodeURIComponent(name) : fallback;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
