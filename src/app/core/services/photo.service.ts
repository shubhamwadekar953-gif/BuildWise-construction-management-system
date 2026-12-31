import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { map, shareReplay, tap } from 'rxjs/operators';
import { PhotoPage, Rec } from '../models';
import { ApiService, Query } from './api.service';
import { AuthService } from './auth.service';

const KEEP = 150;
const KEEP_BYTES = 30 * 1024 * 1024;
interface Picture { url$: Observable<string>; url?: string; bytes: number; }

/** Project photos need the bearer token, so they are fetched as data and shown from memory instead of a plain image address. */
@Injectable({ providedIn: 'root' })
export class PhotoService {
  private readonly cache = new Map<string, Picture>();
  private bytes = 0;
  /** Raised at sign-out: a picture asked for before that is not kept for the next person. */
  private session = 0;
  constructor(private api: ApiService, auth: AuthService) { auth.user$.subscribe((u) => { if (!u) this.clear(); }); }

  /** Path under the API that returns an image, for example "photos/<id>/thumb". */
  url(path: string): Observable<string> {
    const hit = this.cache.get(path);
    if (hit) { this.cache.delete(path); this.cache.set(path, hit); return hit.url$; }
    const entry: Picture = { url$: null as unknown as Observable<string>, bytes: 0 }; const session = this.session;
    entry.url$ = this.api.blob(path).pipe(
      map((b) => { entry.bytes = b.size; return (entry.url = URL.createObjectURL(b)); }),
      tap({ next: () => { if (session !== this.session) return; this.bytes += entry.bytes; this.cache.set(path, entry); this.trim(); }, error: () => this.cache.delete(path) }),
      // Leaving the screen before a picture arrived stops its download; one that arrived is kept.
      shareReplay({ bufferSize: 1, refCount: true }));
    this.cache.set(path, entry);
    return entry.url$;
  }
  /** Address of a picture that is already in memory. */
  ready(path: string): string | null { return this.cache.get(path)?.url ?? null; }
  /** Pictures seen longest ago make room, by number and by size. */
  private trim(): void {
    for (const [path, e] of Array.from(this.cache)) {
      if (this.cache.size <= KEEP && this.bytes <= KEEP_BYTES) return;
      if (e.url) { this.cache.delete(path); this.bytes -= e.bytes; URL.revokeObjectURL(e.url); }
    }
  }
  list(query: Query): Observable<PhotoPage> { return this.api.get<PhotoPage>('photos', query); }
  watch(query: Query): Observable<PhotoPage> { return this.api.watch<PhotoPage>('photos', query); }
  update(id: string, body: Rec): Observable<Rec> { return this.api.patch(`photos/${id}`, body); }
  remove(id: string): Observable<void> { return this.api.delete(`photos/${id}`); }
  add(project: string, file: File, fields: Record<string, string>): Observable<Rec> { return this.api.upload(file, `projects/${project}/photos`, fields); }
  private clear(): void { this.cache.forEach((e) => e.url && URL.revokeObjectURL(e.url)); this.cache.clear(); this.bytes = 0; this.session++; }
}
