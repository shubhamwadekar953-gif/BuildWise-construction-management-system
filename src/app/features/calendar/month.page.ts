import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { Rec } from '../../core/models';
import { ApiService } from '../../core/services/api.service';

interface Cell { date: Date; key: string; other: boolean; today: boolean; events: Rec[]; }
const key = (d: Date) => d.toLocaleDateString('en-CA');

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="stack"><app-page-header title="Calendar"><a class="btn" routerLink="/calendar/list"><app-icon name="list"></app-icon>List</a><a *appCan="'calendar:create'" class="btn primary" routerLink="/calendar/new"><app-icon name="add"></app-icon>New event</a></app-page-header>
    <section class="card"><div class="card-head"><h2>{{ month | date: 'MMMM y' }}</h2><div class="row-flex"><button class="btn sm" (click)="move(0)">Today</button><button class="icon-btn" (click)="move(-1)" aria-label="Previous month"><app-icon name="chevron_left"></app-icon></button><button class="icon-btn" (click)="move(1)" aria-label="Next month"><app-icon name="chevron_right"></app-icon></button></div></div>
      <div class="scroll"><div class="grid"><div *ngFor="let d of days" class="dow">{{ d }}</div><div *ngFor="let c of cells" class="cell" [class.other]="c.other"><span class="n num" [class.today]="c.today">{{ c.date.getDate() }}</span><a *ngFor="let e of c.events.slice(0, 3)" [routerLink]="['/calendar', e._id]" class="ev" [matTooltip]="e.title + (e.location ? ' · ' + e.location : '')"><span class="num">{{ e.allDay ? '' : (e.start | date: 'HH:mm') }}</span> {{ e.title }}</a><a *ngIf="c.events.length > 3" class="small" routerLink="/calendar/list" [queryParams]="{ from: c.key, to: c.key }">{{ c.events.length - 3 }} more</a></div></div></div></section></div>`,
  styles: ['.scroll{overflow-x:auto}.grid{display:grid;grid-template-columns:repeat(7,minmax(104px,1fr))}.dow{padding:8px 10px;font-size:12.5px;color:var(--ink-2);border-bottom:1px solid var(--line)}.cell{min-height:112px;padding:6px;border-right:1px solid var(--line);border-bottom:1px solid var(--line);display:grid;gap:3px;align-content:start;min-width:0}.cell:nth-child(7n){border-right:0}.other{background:var(--surface-2)}.other .n{color:var(--ink-3)}.n{width:26px;height:26px;display:grid;place-items:center;border-radius:50%;font-size:13px}.today{background:var(--brand);color:var(--on-brand);font-weight:600}.ev{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12.5px;padding:2px 6px;border-radius:4px;background:var(--brand-soft);color:var(--ink)}'],
})
export class MonthPage implements OnInit {
  readonly days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']; month = new Date(new Date().getFullYear(), new Date().getMonth(), 1); cells: Cell[] = [];
  constructor(private api: ApiService, private cdr: ChangeDetectorRef) {}
  ngOnInit(): void { this.build(); }
  move(n: number): void { const now = new Date(); this.month = n ? new Date(this.month.getFullYear(), this.month.getMonth() + n, 1) : new Date(now.getFullYear(), now.getMonth(), 1); this.build(); }
  private build(): void {
    const first = new Date(this.month); first.setDate(1 - ((first.getDay() + 6) % 7));
    this.cells = Array.from({ length: 42 }, (_, i) => { const date = new Date(first.getFullYear(), first.getMonth(), first.getDate() + i); return { date, key: key(date), other: date.getMonth() !== this.month.getMonth(), today: key(date) === key(new Date()), events: [] }; });
    if (this.cells[35]!.other) this.cells.length = 35;
    const end = new Date(this.cells[this.cells.length - 1]!.date.getTime() + 86_400_000 - 1);
    const cells = this.cells;
    this.api.list('calendar', { from: first.toISOString(), to: end.toISOString(), pageSize: 100 }).subscribe((p) => { if (cells !== this.cells) return; /* another month was opened meanwhile */ for (const c of cells) c.events = p.items.filter((e) => key(new Date(e.start)) === c.key); this.cdr.markForCheck(); });
  }
}
