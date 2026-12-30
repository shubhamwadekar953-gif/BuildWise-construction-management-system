import { AfterViewChecked, ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, OnDestroy, OnInit, TemplateRef, ViewChild } from '@angular/core';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { Subject } from 'rxjs';
import { finalize, takeUntil } from 'rxjs/operators';
import { Rec } from '../../core/models';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { SocketService } from '../../core/services/socket.service';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<section class="card chat" [class.reading]="active"><aside><div class="card-head"><h1>Messages</h1><button class="icon-btn" (click)="start()" aria-label="New conversation"><app-icon name="add"></app-icon></button></div>
      <ul><li *ngFor="let c of channels"><button (click)="open(c)" [class.on]="c._id === active?._id"><app-avatar [name]="c.name"></app-avatar><span class="grow"><span class="spread"><b class="truncate">{{ c.name }}</b><small class="muted nowrap">{{ c.lastMessageAt | ago }}</small></span><small class="muted truncate line">{{ c.lastMessage || 'No messages yet' }}</small></span><span *ngIf="c.unread" class="un num">{{ c.unread }}</span></button></li></ul><p *ngIf="loaded && !channels.length" class="card-body muted">No conversations yet. Start one with the button above.</p></aside>
    <div class="pane" *ngIf="active as a; else none"><div class="card-head"><button class="icon-btn back" (click)="active = null" aria-label="Back to conversations"><app-icon name="arrow_back"></app-icon></button><div class="grow"><h2>{{ a.name }}</h2><p class="small muted truncate">{{ members(a) }}</p></div></div>
      <div class="log" #log role="log" aria-live="polite"><button *ngIf="more" class="btn quiet sm" (click)="older()">Load earlier messages</button><div *ngFor="let m of messages; trackBy: id" class="msg" [class.mine]="m.author?._id === me"><p class="small muted">{{ m.author?._id === me ? 'You' : m.author?.name }} · {{ m.createdAt | date: 'd MMM, HH:mm' }}</p><p class="bub">{{ m.body }}</p></div></div>
      <form (ngSubmit)="send()"><label for="msg" class="sr-only">Message</label><textarea id="msg" name="msg" class="control" rows="1" [(ngModel)]="text" maxlength="4000" placeholder="Write a message" (keydown.enter)="enter($any($event))"></textarea><button class="btn primary" [disabled]="!text.trim() || busy">Send</button></form></div><ng-template #none><div class="pane empty"><app-empty icon="forum" title="Select a conversation"></app-empty></div></ng-template></section>
    <ng-template #dialog><div class="dialog-head"><h2>New conversation</h2></div><div class="dialog-body stack"><div class="field"><label for="ppl">People</label><div class="ppl" id="ppl"><label *ngFor="let p of contacts" class="check"><input type="checkbox" [checked]="picked.has(p._id)" (change)="pick(p._id)">{{ p.name }} <span class="small muted">{{ p.jobTitle }}</span></label></div></div><div class="field" *ngIf="picked.size > 1"><label for="gn">Group name</label><input id="gn" class="control" [(ngModel)]="name" maxlength="80"></div></div><div class="dialog-foot"><button class="btn" mat-dialog-close>Cancel</button><button class="btn primary" [disabled]="!picked.size || (picked.size > 1 && !name.trim())" (click)="create()">Start</button></div></ng-template>`,
  styles: [`.chat{display:grid;grid-template-columns:310px minmax(0,1fr);height:calc(100vh - 108px);min-height:420px;overflow:hidden}aside{border-right:1px solid var(--line);overflow-y:auto}aside h1{font-size:16px}aside li button{display:flex;gap:10px;align-items:center;width:100%;border:0;border-bottom:1px solid var(--line);background:none;padding:11px 16px;cursor:pointer;text-align:left}aside li button:hover{background:var(--hover)}aside li .on{background:var(--brand-soft)}.grow{flex:1;min-width:0}.line{display:block}.un{background:var(--brand);color:var(--on-brand);border-radius:10px;padding:0 7px;font-size:12px;font-weight:600}
    .pane{display:flex;flex-direction:column;min-width:0;min-height:0}.empty{justify-content:center}.log{flex:1;overflow-y:auto;padding:18px 20px;display:flex;flex-direction:column;gap:12px}.msg{max-width:min(560px,82%)}.mine{align-self:flex-end;text-align:right}.bub{display:inline-block;text-align:left;background:var(--mute-soft);padding:8px 12px;border-radius:8px;white-space:pre-wrap;overflow-wrap:anywhere;margin-top:2px}.mine .bub{background:var(--brand-soft)}form{display:flex;gap:10px;padding:12px 16px;border-top:1px solid var(--line)}form textarea{min-height:40px;max-height:140px}.back{display:none}.ppl{max-height:300px;overflow:auto;display:grid}@media(max-width:800px){.chat{grid-template-columns:minmax(0,1fr);height:calc(100vh - 100px);height:calc(100dvh - 100px)}.chat:not(.reading) .pane,.chat.reading aside{display:none}.back{display:inline-grid}}@media(max-width:760px){.chat{height:calc(100dvh - 84px - var(--tabbar))}}`],
})
export class ChatPage implements OnInit, AfterViewChecked, OnDestroy {
  @ViewChild('log') log?: ElementRef<HTMLElement>; @ViewChild('dialog') dialog!: TemplateRef<unknown>;
  channels: Rec[] = []; messages: Rec[] = []; active: Rec = null; contacts: Rec[] = []; picked = new Set<string>(); name = ''; text = ''; busy = false; more = false; loaded = false; readonly me = this.auth.user!._id;
  private stick = false; private ref?: MatDialogRef<unknown>; private readonly destroy$ = new Subject<void>();
  constructor(private api: ApiService, private auth: AuthService, private socket: SocketService, private dialogs: MatDialog, private cdr: ChangeDetectorRef) {}
  id = (_: number, m: Rec): string => m._id;
  members = (c: Rec): string => c.members.map((m: Rec) => m.user?.name).filter(Boolean).join(', ');
  ngOnInit(): void {
    this.load(true);
    this.socket.channels$.pipe(takeUntil(this.destroy$)).subscribe(() => this.load());
    this.socket.messages$.pipe(takeUntil(this.destroy$)).subscribe((m) => { if (m.channel === this.active?._id) { this.append(m); this.read(); } this.load(); });
  }
  ngOnDestroy(): void { this.destroy$.next(); this.destroy$.complete(); }
  ngAfterViewChecked(): void { if (this.stick && this.log) { this.log.nativeElement.scrollTop = this.log.nativeElement.scrollHeight; this.stick = false; } }
  private load(first = false): void { this.api.get<Rec[]>('channels').subscribe((c) => { this.channels = c.map((x) => (x._id === this.active?._id ? { ...x, unread: 0 } : x)); this.loaded = true; if (first && c[0] && window.innerWidth > 800) this.open(c[0]); this.cdr.markForCheck(); }); }
  open(c: Rec): void { this.active = c; this.messages = []; this.api.get<Rec[]>(`channels/${c._id}/messages`).subscribe((m) => { if (this.active !== c) return; this.messages = m; this.more = m.length === 50; this.stick = true; c.unread = 0; this.cdr.markForCheck(); }); this.read(); }
  older(): void { this.api.get<Rec[]>(`channels/${this.active._id}/messages`, { before: this.messages[0].createdAt }).subscribe((m) => { this.messages = [...m, ...this.messages]; this.more = m.length === 50; this.cdr.markForCheck(); }); }
  private read(): void { this.api.post(`channels/${this.active._id}/read`).subscribe(); }
  private append(m: Rec): void { if (!this.messages.some((x) => x._id === m._id)) { this.messages = [...this.messages, m]; this.stick = true; this.cdr.markForCheck(); } }
  enter(e: KeyboardEvent): void { if (!e.shiftKey && !e.isComposing) { e.preventDefault(); this.send(); } }
  send(): void { const body = this.text.trim(); if (!body || this.busy) return; this.busy = true; this.api.post(`channels/${this.active._id}/messages`, { body }).pipe(finalize(() => { this.busy = false; this.cdr.markForCheck(); })).subscribe((m) => { this.text = ''; this.append(m); }); }
  start(): void { this.picked.clear(); this.name = ''; this.api.get<Rec[]>('channels/contacts').subscribe((c) => { this.contacts = c; this.ref = this.dialogs.open(this.dialog, { width: '460px', maxWidth: '94vw' }); }); }
  pick(id: string): void { if (this.picked.has(id)) this.picked.delete(id); else this.picked.add(id); }
  create(): void { const members = [...this.picked]; const direct = members.length === 1; this.api.post('channels', { name: direct ? this.contacts.find((c) => c._id === members[0])!.name : this.name.trim(), kind: direct ? 'direct' : 'group', members }).subscribe((c) => { this.ref?.close(); this.api.get<Rec[]>('channels').subscribe((l) => { this.channels = l; const x = l.find((y) => y._id === c._id); if (x) this.open(x); this.cdr.markForCheck(); }); }); }
}
