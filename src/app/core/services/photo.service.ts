import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { map, shareReplay, tap } from 'rxjs/operators';
import { PhotoPage, Rec } from '../models';
import { ApiService, Query } from './api.service';
import { AuthService } from './auth.service';

const KEEP = 150;

/** Project photos need the bearer token, so they are fetched as data and shown from memory instead of a plain image address. */
@Injectable({ providedIn: 'root' })
export class PhotoService {
  private readonly cache = new Map<string, { url$: Observable<string>; url?: string }>();
  constructor(private api: ApiService, auth: AuthService) { auth.user$.subscribe((u) => { if (!u) this.clear(); }); }

  /** Path under the API that returns an image, for example "photos/<id>/thumb". */
  url(path: string): Observable<string> {
    const hit = this.cache.get(path);
    if (hit) { this.cache.delete(path); this.cache.set(path, hit); return hit.url$; }
    const entry: { url$: Observable<string>; url?: string } = { url$: null as unknown as Observable<string> };
    entry.url$ = this.api.blob(path).pipe(map((b) => URL.createObjectURL(b)), tap({ next: (u) => (entry.url = u), error: () => this.cache.delete(path) }), shareReplay(1));
    this.cache.set(path, entry);
    if (this.cache.size > KEEP) { const [old, e] = this.cache.entries().next().value as [string, { url?: string }]; this.cache.delete(old); if (e.url) URL.revokeObjectURL(e.url); }
    return entry.url$;
  }
  list(query: Query): Observable<PhotoPage> { return this.api.get<PhotoPage>('photos', query); }
  update(id: string, body: Rec): Observable<Rec> { return this.api.patch(`photos/${id}`, body); }
  remove(id: string): Observable<void> { return this.api.delete(`photos/${id}`); }
  add(project: string, file: File, fields: Record<string, string>): Observable<Rec> { return this.api.upload(file, `projects/${project}/photos`, fields); }
  private clear(): void { this.cache.forEach((e) => e.url && URL.revokeObjectURL(e.url)); this.cache.clear(); }
}
