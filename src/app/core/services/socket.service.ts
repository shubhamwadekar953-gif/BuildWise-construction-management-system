import { Injectable, NgZone, OnDestroy } from '@angular/core';
import type { Socket } from 'socket.io-client';
import { Observable, Subject } from 'rxjs';
import { filter } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { AppNotification, Rec } from '../models';
import { AuthService } from './auth.service';
import { DataCacheService } from './data-cache.service';

export interface ChangeEvent { resource: string; id: string; action: string; project?: string; }

@Injectable({ providedIn: 'root' })
export class SocketService implements OnDestroy {
  private socket: Socket | null = null;
  readonly changes$ = new Subject<ChangeEvent>();
  readonly notifications$ = new Subject<AppNotification>();
  readonly messages$ = new Subject<Rec>();
  readonly channels$ = new Subject<Rec>();

  constructor(private auth: AuthService, private zone: NgZone, private cache: DataCacheService) {
    this.changes$.subscribe(() => this.cache.expire());
    this.auth.user$.subscribe((u) => (u ? this.connect() : this.disconnect()));
  }

  changesOf(...resources: string[]): Observable<ChangeEvent> { return this.changes$.pipe(filter((e) => resources.includes(e.resource))); }

  private wanted = false;
  private connect(): void {
    if (this.wanted) return;
    this.wanted = true;
    this.zone.runOutsideAngular(async () => {
      // Loaded after sign-in, so the first screen does not wait for it.
      const client = await import('socket.io-client').catch(() => null);
      if (!client) { this.wanted = false; setTimeout(() => { if (this.auth.user) this.connect(); }, 10_000); return; } // no connection just now
      const { io } = client;
      if (!this.wanted || this.socket) return;
      const s = io(this.auth.user?.socketUrl || environment.socketUrl || window.location.origin, { transports: ['websocket', 'polling'], auth: (cb) => cb({ token: this.auth.token, companyId: this.auth.companyOverride ?? undefined }) });
      const relay = <T>(event: string, subject: Subject<T>) => s.on(event, (payload: T) => this.zone.run(() => subject.next(payload)));
      relay('resource:changed', this.changes$); relay('notification', this.notifications$); relay('message', this.messages$); relay('channel:created', this.channels$);
      // Changes made while the connection was down were not announced.
      s.io.on('reconnect', () => this.cache.expire());
      s.on('connect_error', (e) => {
        // The access token expired while the connection was down: renew it once, then reconnect.
        if (e.message === 'unauthorized') this.auth.refresh().subscribe({ next: () => setTimeout(() => s.connect(), 1000), error: () => setTimeout(() => { if (this.socket === s) s.connect(); }, 15_000) });
      });
      this.socket = s;
    });
  }
  private disconnect(): void { this.wanted = false; this.socket?.disconnect(); this.socket = null; }
  ngOnDestroy(): void { this.disconnect(); }
}
