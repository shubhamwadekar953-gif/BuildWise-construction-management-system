import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { finalize } from 'rxjs/operators';
import { ApiError, Rec } from '../../core/models';
import { ApiService } from '../../core/services/api.service';
import { ColumnDef } from '../../shared/resource-config';
import { ChartSeries } from '../../shared/components/chart.component';

const CHARTS: Record<string, { label: string; series: [string, string][] }> = {
  'project-cost': { label: 'name', series: [['budget', 'Budget'], ['actual', 'Actual'], ['committed', 'Committed']] }, cashflow: { label: 'month', series: [['income', 'Money in'], ['outflow', 'Money out']] },
  'material-consumption': { label: 'material', series: [['value', 'Value used']] }, suppliers: { label: 'name', series: [['spend', 'Spend']] },
};
const DATED = ['material-consumption', 'attendance'];
const PROJECT = ['project-cost', 'cashflow', 'material-consumption', 'attendance'];

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="stack"><app-page-header title="Reports"><ng-container *ngIf="report"><button class="btn" [disabled]="busy" (click)="save('xlsx')"><app-icon name="table_view"></app-icon>Excel</button><button class="btn" [disabled]="busy" (click)="save('pdf')"><app-icon name="picture_as_pdf"></app-icon>PDF</button></ng-container></app-page-header>
    <div class="cols"><nav class="card" aria-label="Reports"><button *ngFor="let r of catalogue" (click)="choose(r.key)" [class.on]="r.key === key"><b>{{ r.title }}</b><small class="muted">{{ r.description }}</small></button></nav>
      <div class="stack"><section class="card"><div class="filters" *ngIf="usesProject || usesDates"><app-ref-select *ngIf="usesProject" class="pick" resource="projects" placeholder="All projects" [(ngModel)]="project" (ngModelChange)="run()"></app-ref-select><ng-container *ngIf="usesDates"><label class="row-flex small">From<input type="date" class="control" [(ngModel)]="from" (change)="run()"></label><label class="row-flex small">To<input type="date" class="control" [(ngModel)]="to" (change)="run()"></label></ng-container></div>
        <app-skeleton *ngIf="!report && !error"></app-skeleton><app-error *ngIf="error" [message]="error" (retry)="run()"></app-error><ng-container *ngIf="report as r"><div *ngIf="series.length && r.rows.length" class="card-body chart"><app-chart [title]="r.title" [labels]="labels" [series]="series" unit="money" [horizontal]="key !== 'cashflow'" [height]="key === 'cashflow' ? 260 : 50 + labels.length * (series.length > 1 ? 56 : 34)" [axis]="r.columns[0].label"></app-chart></div>
          <app-table *ngIf="r.rows.length; else none" [columns]="columns" [rows]="r.rows" [clickable]="false"></app-table><ng-template #none><app-empty icon="bar_chart" title="No data for this selection"></app-empty></ng-template><dl *ngIf="totals.length && r.rows.length" class="totals num"><ng-container *ngFor="let t of totals"><div><dt class="small muted">Total {{ t.label.toLowerCase() }}</dt><dd class="strong">{{ t.value | money }}</dd></div></ng-container></dl></ng-container></section></div></div></div>`,
  styles: ['.cols{display:grid;gap:16px;grid-template-columns:minmax(0,1fr);align-items:start}@media(min-width:1100px){.cols{grid-template-columns:222px minmax(0,1fr)}}nav{overflow:hidden}nav button{display:grid;width:100%;text-align:left;border:0;border-bottom:1px solid var(--line);background:none;padding:12px 16px;cursor:pointer}nav button:last-child{border:0}nav b{font-weight:500}nav button:hover{background:var(--hover)}nav .on{background:var(--brand-soft)}.filters{display:flex;gap:14px;flex-wrap:wrap;padding:14px 20px;border-bottom:1px solid var(--line)}.pick{width:250px}.filters .control{width:auto}.chart{border-bottom:1px solid var(--line)}.totals{display:flex;gap:32px;flex-wrap:wrap;padding:14px 20px;border-top:1px solid var(--line)}'],
})
export class ReportsPage implements OnInit {
  catalogue: Rec[] = []; key = ''; report: Rec = null; columns: ColumnDef[] = []; labels: string[] = []; series: ChartSeries[] = []; totals: { label: string; value: number }[] = []; project: string | null = null; from = ''; to = ''; busy = false; error = '';
  constructor(private api: ApiService, private route: ActivatedRoute, private router: Router, private cdr: ChangeDetectorRef) {}
  get usesProject(): boolean { return PROJECT.includes(this.key); }
  get usesDates(): boolean { return DATED.includes(this.key); }
  private get query(): Rec { return { project: this.usesProject ? this.project : null, from: this.usesDates ? this.from : null, to: this.usesDates ? this.to : null }; }
  ngOnInit(): void { this.api.get<Rec[]>('reports').subscribe((c) => { this.catalogue = c; const wanted = this.route.snapshot.queryParamMap.get('report'); const first = c.find((r) => r.key === wanted) ?? c[0]; if (first) this.choose(first.key); this.cdr.markForCheck(); }); }
  choose(key: string): void { this.key = key; void this.router.navigate([], { queryParams: { report: key }, replaceUrl: true }); this.run(); }
  run(): void {
    this.report = null; this.error = ''; const key = this.key;
    this.api.get(`reports/${key}`, this.query).subscribe({ next: (r) => {
      if (key !== this.key) return;
      this.report = r; const coded = r.columns.some((c: Rec) => c.key === 'name') && r.columns.some((c: Rec) => c.key === 'code');
      this.columns = r.columns.filter((c: Rec) => !(coded && c.key === 'code')).map((c: Rec) => ({ key: c.key, label: c.label, sub: coded && c.key === 'name' ? 'code' : undefined, type: c.type === 'percent' ? (c.key === 'progress' ? 'progress' : 'number') : c.type === 'text' ? (['trade', 'unit'].includes(c.key) ? 'enum' : c.key === 'status' ? 'status' : 'text') : c.type }));
      const chart = CHARTS[key]; const rows = r.rows.slice(0, 12); this.labels = chart ? rows.map((x: Rec) => x[chart.label]) : []; this.series = chart ? chart.series.map(([k, label]) => ({ label, data: rows.map((x: Rec) => x[k]) })) : [];
      this.totals = r.columns.filter((c: Rec) => c.type === 'money').map((c: Rec) => ({ label: c.label, value: r.rows.reduce((a: number, x: Rec) => a + (x[c.key] || 0), 0) })); this.cdr.markForCheck();
    }, error: (e: ApiError) => { this.error = e.message; this.cdr.markForCheck(); } });
  }
  save(format: string): void { this.busy = true; this.api.download(`reports/${this.key}`, { ...this.query, format }).pipe(finalize(() => { this.busy = false; this.cdr.markForCheck(); })).subscribe(); }
}
