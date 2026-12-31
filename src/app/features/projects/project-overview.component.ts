import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Input, OnChanges } from '@angular/core';
import { of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { Rec } from '../../core/models';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { humanize } from '../../shared/pipes/pipes';
import { ColumnDef, ResourceConfig } from '../../shared/resource-config';

const OnPush = ChangeDetectionStrategy.OnPush;

/** Records of one project inside a tab, as cards or as a table, with a way into the full module. */
@Component({
  selector: 'app-project-records', changeDetection: OnPush,
  template: `<app-panel *ngIf="auth.can((permission || resource) + ':read')" [title]="title" [padded]="false"><ng-container actions><span *ngIf="total !== null" class="small muted num">{{ total }}</span><a *ngIf="canAdd" class="btn sm" [routerLink]="['/', resource, 'new']" [queryParams]="{ project: project }"><app-icon name="add"></app-icon>Add</a><a class="small" [routerLink]="['/', resource]" [queryParams]="query">Open list</a></ng-container>
    <app-skeleton *ngIf="!rows && !failed" [rows]="3"></app-skeleton><p *ngIf="failed" class="card-body muted">This list could not be loaded. <button class="btn sm" (click)="load()">Try again</button></p>
    <ng-container *ngIf="rows"><div *ngIf="rows.length && config" class="card-body"><app-record-cards [config]="config!" [rows]="rows"></app-record-cards></div><app-table *ngIf="rows.length && !config" [linkBase]="'/' + resource" [columns]="columns" [rows]="rows" [clickable]="false"></app-table><p *ngIf="!rows.length" class="card-body muted">{{ empty }}</p></ng-container></app-panel>`,
  styles: [':host{display:block;min-width:0}'],
})
export class ProjectRecordsComponent implements OnChanges {
  @Input() project = ''; @Input() resource = ''; @Input() permission = ''; @Input() title = ''; @Input() columns: ColumnDef[] = []; @Input() config?: ResourceConfig; @Input() filter: Rec = {}; @Input() empty = 'Nothing recorded for this project yet.'; @Input() size = 8; @Input() add = true;
  rows: Rec[] | null = null; total: number | null = null; failed = false; private key = '';
  constructor(private api: ApiService, public auth: AuthService, private cdr: ChangeDetectorRef) {}
  get query(): Rec { return { project: this.project, ...this.filter }; }
  get canAdd(): boolean { return this.add && this.auth.can(`${this.permission || this.resource}:create`); }
  ngOnChanges(): void { const key = `${this.resource}|${this.project}`; if (key !== this.key && this.auth.can(`${this.permission || this.resource}:read`)) { this.key = key; this.load(); } }
  load(): void { this.failed = false; this.api.watchList(this.resource, { ...this.query, pageSize: this.size }).subscribe({ next: (p) => { this.rows = p.items; this.total = p.total; this.cdr.markForCheck(); }, error: () => { this.failed = true; this.cdr.markForCheck(); } }); }
}

/** Budget, actual and committed cost with the split by category. */
@Component({
  selector: 'app-project-costs', changeDetection: OnPush,
  template: `<div class="stack" *ngIf="cost as c"><app-stat-strip><app-stat label="Contract value" [value]="c.contractValue | money: true"></app-stat><app-stat label="Approved budget" [value]="c.budget | money: true"></app-stat><app-stat label="Actual cost" [value]="c.actual | money: true" [note]="c.budget ? (c.utilisation | number: '1.0-0') + '% of budget' : 'No approved budget'" [tone]="c.budget && c.actual > c.budget ? 'bad' : undefined"></app-stat><app-stat label="Committed" [value]="c.committed | money: true" note="Ordered, not yet billed"></app-stat><app-stat *ngIf="c.budget" label="Budget left" [value]="c.budget - c.actual - c.committed | money: true" [tone]="c.budget - c.actual - c.committed < 0 ? 'bad' : undefined"></app-stat></app-stat-strip>
    <app-panel *ngIf="labels.length" title="Budget against actual cost"><app-chart title="Budget against actual cost by category" axis="Category" unit="money" [labels]="labels" [series]="series" [height]="230"></app-chart></app-panel></div>`,
})
export class ProjectCostsComponent implements OnChanges {
  @Input() project = ''; cost: Rec = null; labels: string[] = []; series: { label: string; data: number[] }[] = [];
  constructor(private api: ApiService, private auth: AuthService, private cdr: ChangeDetectorRef) {}
  ngOnChanges(): void {
    if (!this.auth.can('budgets:read')) return;
    this.api.watch(`projects/${this.project}/financials`).pipe(catchError(() => of(null))).subscribe((c) => {
      this.cost = c; const rows: [string, Rec][] = Object.entries(c?.byCategory ?? {});
      this.labels = rows.map(([k]) => humanize(k)); this.series = [{ label: 'Budget', data: rows.map(([, v]) => v.budget) }, { label: 'Actual', data: rows.map(([, v]) => v.actual) }]; this.cdr.markForCheck();
    });
  }
}

interface Bar { id: string; name: string; from: number; width: number; progress: number; late: boolean; milestone: boolean; dates: string; }
/** Planned activities against today. The full timeline with links between activities is one click away. */
@Component({
  selector: 'app-project-plan', changeDetection: OnPush,
  template: `<app-panel title="Planned activities" [padded]="false"><ng-container actions><a *appCan="'schedule:create'" class="btn sm" routerLink="/schedule/new" [queryParams]="{ project: project }"><app-icon name="add"></app-icon>Add</a><a class="small" routerLink="/schedule/timeline" [queryParams]="{ project: project }">Open timeline</a></ng-container>
    <app-skeleton *ngIf="!bars" [rows]="5"></app-skeleton><p *ngIf="bars && !bars.length" class="card-body muted">No activities planned yet.</p>
    <ul *ngIf="bars?.length"><li *ngFor="let b of bars"><a [routerLink]="['/schedule', b.id]" class="truncate" [title]="b.name">{{ b.name }}</a><div class="track" [title]="b.dates"><s *ngIf="now !== null" [style.left.%]="now"></s><i [class.late]="b.late" [class.ms]="b.milestone" [style.left.%]="b.from" [style.width.%]="b.milestone ? null : b.width"><b [style.width.%]="b.progress"></b></i></div><span class="small num d">{{ b.dates }}</span><span class="small num" [class.tone-bad]="b.late">{{ b.milestone ? 'Milestone' : b.progress + '%' }}</span></li></ul>
    <p *ngIf="bars?.length && now !== null" class="card-body small muted foot">The vertical line is today. Red activities should already be further along.</p></app-panel>`,
  styles: ['ul{padding:8px 0}li{display:grid;grid-template-columns:minmax(110px,210px) minmax(80px,1fr) 178px 62px;gap:14px;align-items:center;padding:6px 16px}.track{position:relative;height:20px;background:var(--surface-2);border-radius:2px}s{position:absolute;top:-6px;bottom:-6px;width:1.5px;background:var(--signal);z-index:1}i{position:absolute;top:4px;height:12px;border-radius:2px;background:var(--brand-soft);border:1px solid var(--s1);overflow:hidden;min-width:4px}i b{display:block;height:100%;background:var(--s1)}i.late{border-color:var(--bad);background:var(--bad-soft)}i.late b{background:var(--bad)}i.ms{width:12px;transform:translateX(-6px) rotate(45deg);background:var(--s1);border-radius:1px}.d{color:var(--ink-3);white-space:nowrap}li>span:last-child{text-align:right}.foot{border-top:1px solid var(--line);padding-top:10px;padding-bottom:10px}@media(max-width:760px){li{grid-template-columns:minmax(0,1fr) auto;row-gap:3px}.track{grid-column:1/-1;order:3}.d{display:none}}'],
})
export class ProjectPlanComponent implements OnChanges {
  @Input() project = ''; bars: Bar[] | null = null; now: number | null = null;
  constructor(private api: ApiService, private cdr: ChangeDetectorRef) {}
  ngOnChanges(): void {
    this.api.watchList('schedule', { project: this.project, sort: 'startDate', pageSize: 50 }).pipe(catchError(() => of({ items: [] as Rec[] }))).subscribe((p) => {
      const t = (v: string) => Date.parse(v.slice(0, 10)); const rows = p.items; const today = Date.now();
      const from = Math.min(...rows.map((r) => t(r.startDate))); const span = Math.max(1, Math.max(...rows.map((r) => t(r.endDate) + 86_400_000)) - from);
      const day = (v: string) => new Date(v).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
      this.bars = rows.map((r) => {
        const [a, b] = [t(r.startDate), t(r.endDate) + 86_400_000]; const progress = r.progress ?? 0; const expected = Math.min(100, Math.max(0, ((today - a) / (b - a)) * 100));
        return { id: r._id, name: r.name, from: ((a - from) / span) * 100, width: ((b - a) / span) * 100, progress, late: expected - progress > 15, milestone: !!r.isMilestone, dates: r.isMilestone ? day(r.startDate) : `${day(r.startDate)} to ${day(r.endDate)}` };
      });
      this.now = rows.length && today > from && today < from + span ? ((today - from) / span) * 100 : null; this.cdr.markForCheck();
    });
  }
}
