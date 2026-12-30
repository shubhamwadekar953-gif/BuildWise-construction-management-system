import { Injectable, NgZone, OnDestroy } from '@angular/core';
import { io, Socket } from 'socket.io-client';
import { Observable, Subject } from 'rxjs';
import { filter } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { AppNotification, Rec } from '../models';
import { AuthService } from './auth.service';

export interface ChangeEvent { resource: string; id: string; action: string; project?: string; }

@Injectable({ providedIn: 'root' })
export class SocketService implements OnDestroy {
  private socket: Socket | null = null;
  readonly changes$ = new Subject<ChangeEvent>();
  readonly notifications$ = new Subject<AppNotification>();
  readonly messages$ = new Subject<Rec>();
  readonly channels$ = new Subject<Rec>();

  constructor(private auth: AuthService, private zone: NgZone) {
    this.auth.user$.subscribe((u) => (u ? this.connect() : this.disconnect()));
  }

  changesOf(...resources: string[]): Observable<ChangeEvent> { return this.changes$.pipe(filter((e) => resources.includes(e.resource))); }

  private connect(): void {
    if (this.socket) return;
    this.zone.runOutsideAngular(() => {
      const s = io(this.auth.user?.socketUrl || environment.socketUrl || window.location.origin, { transports: ['websocket', 'polling'], auth: (cb) => cb({ token: this.auth.token, companyId: this.auth.companyOverride ?? undefined }) });
      const relay = <T>(event: string, subject: Subject<T>) => s.on(event, (payload: T) => this.zone.run(() => subject.next(payload)));
      relay('resource:changed', this.changes$); relay('notification', this.notifications$); relay('message', this.messages$); relay('channel:created', this.channels$);
      s.on('connect_error', (e) => {
        // The access token expired while the connection was down: renew it once, then reconnect.
        if (e.message === 'unauthorized') this.auth.refresh().subscribe({ next: () => setTimeout(() => s.connect(), 1000), error: () => setTimeout(() => { if (this.socket === s) s.connect(); }, 15_000) });
      });
      this.socket = s;
    });
  }
  private disconnect(): void { this.socket?.disconnect(); this.socket = null; }
  ngOnDestroy(): void { this.disconnect(); }
}
