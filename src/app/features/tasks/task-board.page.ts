import { CdkDragDrop, moveItemInArray, transferArrayItem } from '@angular/cdk/drag-drop';
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnDestroy, OnInit } from '@angular/core';
import { EMPTY, merge, Subject } from 'rxjs';
import { catchError, debounceTime, startWith, switchMap, takeUntil } from 'rxjs/operators';
import { Page, Rec } from '../../core/models';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { SocketService } from '../../core/services/socket.service';

interface Lane { status: string; label: string; items: Rec[]; }

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="stack"><app-page-header title="Task board" description="Drag a card to change its status, or use the menu on the card."><app-ref-select class="pick" resource="projects" placeholder="All projects" [(ngModel)]="project" (ngModelChange)="reload$.next()"></app-ref-select><label class="check"><input type="checkbox" [(ngModel)]="mine" (ngModelChange)="reload$.next()">My tasks</label><a class="btn" routerLink="/tasks"><app-icon name="list"></app-icon>List</a><a *appCan="'tasks:create'" class="btn primary" routerLink="/tasks/new"><app-icon name="add"></app-icon>New task</a></app-page-header>
    <p *ngIf="total > loaded" class="muted">Showing the {{ loaded }} tasks due first out of {{ total }}. Choose a project to narrow the board.</p>
    <div class="board" cdkDropListGroup><section *ngFor="let l of lanes" class="lane"><h2>{{ l.label }} <span class="muted num">{{ l.items.length }}</span></h2>
      <div class="drop" cdkDropList [cdkDropListData]="l" [cdkDropListDisabled]="!canEdit" (cdkDropListDropped)="drop($event)">
        <article *ngFor="let t of l.items; trackBy: id" class="card" cdkDrag [cdkDragData]="t" [cdkDragStartDelay]="{ touch: 250, mouse: 0 }"><div class="top"><a [routerLink]="['/tasks', t._id]" class="strong">{{ t.title }}</a><button *ngIf="canEdit" class="icon-btn" [matMenuTriggerFor]="move" [attr.aria-label]="'Move ' + t.title"><app-icon name="more_horiz" [size]="18"></app-icon></button><mat-menu #move="matMenu"><ng-container *ngFor="let o of lanes"><button mat-menu-item *ngIf="o !== l" (click)="set(t, l, o)">Move to {{ o.label.toLowerCase() }}</button></ng-container></mat-menu></div>
          <p class="small muted truncate">{{ t.project | refLabel }}</p><div class="meta"><app-status *ngIf="t.priority === 'high' || t.priority === 'critical'" [value]="t.priority"></app-status><span *ngIf="t.dueDate" class="small num nowrap" [class.tone-bad]="late(t)">{{ late(t) ? 'Overdue ' : 'Due ' }}{{ t.dueDate | day }}</span><app-avatar *ngIf="t.assignee" [name]="t.assignee.name" [matTooltip]="t.assignee.name"></app-avatar></div></article></div></section></div></div>`,
  styles: ['.pick{width:220px}.board{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(212px,1fr);gap:14px;overflow-x:auto;padding-bottom:10px}.lane{background:var(--mute-soft);border-radius:8px;padding:12px 10px;min-width:0}.lane h2{padding:0 4px 10px}.drop{display:grid;gap:8px;min-height:120px;align-content:start}.card{padding:11px 12px;cursor:grab}.top{display:flex;gap:6px;justify-content:space-between;align-items:flex-start}.top a{color:var(--ink)}.icon-btn{width:26px;height:26px;margin:-3px -5px 0 0;flex:none}.meta{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:9px;min-height:26px}app-avatar{margin-left:auto;width:26px;height:26px;font-size:11px}.cdk-drag-preview{box-shadow:var(--shadow)}.cdk-drag-placeholder{opacity:.35}'],
})
export class TaskBoardPage implements OnInit, OnDestroy {
  lanes: Lane[] = [['todo', 'To do'], ['in_progress', 'In progress'], ['review', 'In review'], ['blocked', 'Blocked'], ['done', 'Done']].map(([status, label]) => ({ status: status!, label: label!, items: [] }));
  project: string | null = null; mine = false; total = 0; loaded = 0; readonly canEdit = this.auth.can('tasks:update'); readonly reload$ = new Subject<void>(); private readonly destroy$ = new Subject<void>();
  constructor(private api: ApiService, private auth: AuthService, private socket: SocketService, private cdr: ChangeDetectorRef) {}
  id = (_: number, t: Rec): string => t._id;
  late = (t: Rec): boolean => t.status !== 'done' && t.dueDate.slice(0, 10) < new Date().toISOString().slice(0, 10);
  ngOnInit(): void {
    merge(this.reload$, this.socket.changesOf('tasks').pipe(debounceTime(800))).pipe(startWith(undefined), switchMap(() => this.api.list('tasks', { project: this.project, assignee: this.mine ? this.auth.user?._id : null, sort: 'dueDate', pageSize: 100 }).pipe(catchError(() => EMPTY /* announced; the next change loads again */))), takeUntil(this.destroy$)).subscribe((p: Page) => {
      for (const l of this.lanes) l.items = p.items.filter((t) => t.status === l.status);
      this.total = p.total; this.loaded = p.items.length; this.cdr.markForCheck();
    });
  }
  ngOnDestroy(): void { this.destroy$.next(); this.destroy$.complete(); }
  drop(e: CdkDragDrop<Lane>): void {
    if (e.previousContainer === e.container) { moveItemInArray(e.container.data.items, e.previousIndex, e.currentIndex); return; }
    transferArrayItem(e.previousContainer.data.items, e.container.data.items, e.previousIndex, e.currentIndex);
    this.save(e.item.data, e.container.data.status);
  }
  set(t: Rec, from: Lane, to: Lane): void { from.items = from.items.filter((x) => x !== t); to.items = [t, ...to.items]; this.save(t, to.status); }
  private save(t: Rec, status: string): void { t.status = status; this.api.patch(`tasks/${t._id}`, { status }).subscribe({ error: () => this.reload$.next() }); }
}
