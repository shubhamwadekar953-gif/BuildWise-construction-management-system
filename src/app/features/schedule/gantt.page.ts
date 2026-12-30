import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Rec } from '../../core/models';
import { ApiService } from '../../core/services/api.service';

const DAY = 86_400_000; const ROW = 38; const day = (v: string) => Date.parse(v.slice(0, 10));

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="stack"><app-page-header title="Project timeline" description="Critical activities have no slack: any delay moves the finish date."><app-ref-select class="pick" resource="projects" placeholder="Choose a project" [clearable]="false" [(ngModel)]="project" (ngModelChange)="choose($event)"></app-ref-select><a class="btn" routerLink="/schedule"><app-icon name="list"></app-icon>List</a><a *appCan="'schedule:create'" class="btn primary" routerLink="/schedule/new" [queryParams]="{ project: project }"><app-icon name="add"></app-icon>New activity</a></app-page-header>
    <section class="card"><app-empty *ngIf="!project" icon="view_timeline" title="Choose a project" text="The timeline shows one project at a time."></app-empty><app-skeleton *ngIf="project && !rows"></app-skeleton>
      <app-empty *ngIf="rows && !rows.length" icon="view_timeline" title="No activities planned" text="Add activities and link them to build the schedule."></app-empty>
      <ng-container *ngIf="rows?.length"><ul class="legend"><li><i class="crit"></i>Critical</li><li><i></i>Has slack</li><li><i class="done"></i>Completed share</li><li><i class="now"></i>Today</li></ul>
        <div class="gantt"><div class="names"><div class="hd">Activity</div><a *ngFor="let r of rows" [routerLink]="['/schedule', r._id]" class="nm"><span class="muted num small">{{ r.wbs }}</span><span class="truncate">{{ r.name }}</span></a></div>
          <div class="scroll"><svg [attr.width]="width" [attr.height]="height" role="img" aria-label="Gantt chart"><g *ngFor="let m of months"><line [attr.x1]="m.x" [attr.x2]="m.x" y1="0" [attr.y2]="height" class="grid"/><text [attr.x]="m.x + 7" y="23" class="mo">{{ m.label }}</text></g><line *ngFor="let r of rows; let i = index" x1="0" [attr.x2]="width" [attr.y1]="38 + i * 38" [attr.y2]="38 + i * 38" class="grid"/>
            <path *ngFor="let l of links" [attr.d]="l" class="link"/>
            <g *ngFor="let r of rows; let i = index"><title>{{ r.name }}: {{ r.startDate | day }} to {{ r.endDate | day }}, {{ r.progress || 0 }}% complete, {{ r.critical ? 'critical' : r.slackDays + ' days slack' }}</title>
              <ng-container *ngIf="!r.isMilestone; else dia"><rect [attr.x]="x(r.startDate)" [attr.y]="48 + i * 38" [attr.width]="w(r)" height="18" rx="3" [attr.class]="r.critical ? 'bar crit' : 'bar'"/><rect [attr.x]="x(r.startDate)" [attr.y]="62 + i * 38" [attr.width]="w(r) * (r.progress || 0) / 100" height="4" class="prog"/><text [attr.x]="x(r.startDate) + w(r) + 6" [attr.y]="61 + i * 38" class="pc">{{ r.progress || 0 }}%</text></ng-container>
              <ng-template #dia><path [attr.d]="diamond(r, i)" [attr.class]="r.critical ? 'bar crit' : 'bar'"/></ng-template></g>
            <line *ngIf="now > 0" [attr.x1]="now" [attr.x2]="now" y1="30" [attr.y2]="height" class="today"/></svg></div></div></ng-container></section></div>`,
  styles: [`.pick{width:280px}.legend{display:flex;gap:18px;flex-wrap:wrap;padding:12px 20px;border-bottom:1px solid var(--line);color:var(--ink-2);font-size:13px}.legend li{display:flex;align-items:center;gap:6px}.legend i{width:16px;height:9px;border-radius:2px;background:var(--s1)}.legend .crit{background:var(--s2)}.legend .done{height:4px;background:var(--ink)}.legend .now{width:2px;height:13px;background:var(--bad)}
    .gantt{display:grid;grid-template-columns:minmax(150px,270px) minmax(0,1fr)}.names{border-right:1px solid var(--line)}.hd,.nm{height:38px;display:flex;align-items:center;gap:8px;padding:0 16px;border-bottom:1px solid var(--line)}.hd{font-size:12.5px;color:var(--ink-2)}.nm{color:var(--ink)}.nm .muted{width:26px;flex:none}.scroll{overflow-x:auto}svg{display:block}.grid{stroke:var(--line)}.mo{fill:var(--ink-2);font-size:12px}.pc{fill:var(--ink-2);font-size:11.5px}.bar{fill:var(--s1)}.bar.crit{fill:var(--s2)}.prog{fill:var(--ink)}.link{fill:none;stroke:var(--line-strong);stroke-width:1.3}.today{stroke:var(--bad);stroke-width:1.5}`],
})
export class GanttPage implements OnInit {
  project: string | null = null; rows: Rec[] | null = null; width = 900; height = 0; months: { x: number; label: string }[] = []; links: string[] = []; now = 0; private from = 0; private scale = 4;
  constructor(private api: ApiService, private route: ActivatedRoute, private router: Router, private cdr: ChangeDetectorRef) {}
  ngOnInit(): void {
    this.project = this.route.snapshot.queryParamMap.get('project');
    if (this.project) this.load();
    // Start on a project that already has a plan instead of an empty screen.
    else this.api.list('schedule', { pageSize: 1 }).subscribe((p) => { if (!this.project && p.items[0]) this.choose(p.items[0].project._id); });
  }
  choose(id: string | null): void { this.project = id; void this.router.navigate([], { queryParams: { project: id }, replaceUrl: true }); if (id) this.load(); }
  private load(): void { this.rows = null; this.api.get<Rec[]>('schedule/gantt', { project: this.project }).subscribe((r) => { this.rows = r; if (r.length) this.plan(r); this.cdr.markForCheck(); }); }
  x = (d: string): number => ((day(d) - this.from) / DAY) * this.scale;
  w = (r: Rec): number => Math.max(5, ((day(r.endDate) - day(r.startDate)) / DAY + 1) * this.scale);
  diamond(r: Rec, i: number): string { const cx = this.x(r.startDate) + this.scale / 2; const cy = 38 + i * ROW + 19; return `M${cx} ${cy - 9}L${cx + 9} ${cy}L${cx} ${cy + 9}L${cx - 9} ${cy}Z`; }
  private plan(rows: Rec[]): void {
    const start = new Date(Math.min(...rows.map((r) => day(r.startDate))));
    this.from = Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 1);
    const end = Math.max(...rows.map((r) => day(r.endDate)));
    const days = (end - this.from) / DAY + 20;
    this.scale = Math.min(18, Math.max(2.6, 870 / days));
    this.width = Math.ceil(days * this.scale); this.height = 38 + rows.length * ROW; this.now = Date.now() < end + 20 * DAY ? ((Date.now() - this.from) / DAY) * this.scale : 0;
    this.months = [];
    for (let d = new Date(this.from); d.getTime() < end + 20 * DAY; d.setUTCMonth(d.getUTCMonth() + 1)) this.months.push({ x: ((d.getTime() - this.from) / DAY) * this.scale, label: d.toLocaleDateString('en-GB', { month: 'short', year: '2-digit', timeZone: 'UTC' }) });
    const at = new Map(rows.map((r, i) => [r._id, i]));
    this.links = rows.flatMap((r, i) => (r.dependencies as string[]).filter((d) => at.has(d)).map((d) => { const p = rows[at.get(d)!]!; const x1 = this.x(p.startDate) + this.w(p); const y1 = 57 + at.get(d)! * ROW; const x2 = this.x(r.startDate); const y2 = 57 + i * ROW; const mid = Math.max(x1 + 5, x2 - 7); return x2 >= x1 + 10 ? `M${x1} ${y1}H${mid}V${y2}H${x2}` : `M${x1} ${y1}H${x1 + 5}V${y2 - 14}H${x2 - 7}V${y2}H${x2}`; }));
  }
}
