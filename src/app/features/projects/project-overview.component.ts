import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Inject, OnDestroy, OnInit } from '@angular/core';
import { of, Subject } from 'rxjs';
import { catchError, switchMap, takeUntil } from 'rxjs/operators';
import { Rec } from '../../core/models';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { humanize } from '../../shared/pipes/pipes';
import { RECORD_CONTEXT, RecordContext } from '../../shared/resource-config';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ng-container *ngIf="project as p">
    <app-stat-strip><app-stat label="Physical progress" [value]="(p.progress || 0) + '%'" [note]="'Time elapsed ' + elapsed + '%'" [tone]="elapsed - p.progress > 10 ? 'bad' : undefined"></app-stat><app-stat *ngIf="p.status !== 'completed'" label="Days to planned finish" [value]="daysLeft" [tone]="daysLeft < 0 ? 'bad' : undefined"></app-stat>
      <ng-container *ngIf="cost as c"><app-stat label="Budget" [value]="c.budget | money: true"></app-stat><app-stat label="Actual cost" [value]="c.actual | money: true" [note]="c.budget ? c.utilisation + '% of budget' : 'No approved budget'" [tone]="c.budget && c.actual > c.budget ? 'bad' : undefined"></app-stat><app-stat label="Committed" [value]="c.committed | money: true" note="Ordered, not yet billed"></app-stat></ng-container></app-stat-strip>
    <app-panel *ngIf="cost && labels.length" title="Budget against actual cost" style="margin-top:20px"><app-chart title="Budget against actual cost by category" axis="Category" unit="money" [labels]="labels" [series]="series" [height]="220"></app-chart></app-panel></ng-container>`,
})
export class ProjectOverviewComponent implements OnInit, OnDestroy {
  project: Rec = null; cost: Rec = null; labels: string[] = []; series: { label: string; data: number[] }[] = []; elapsed = 0; daysLeft = 0; private readonly destroy$ = new Subject<void>();
  constructor(@Inject(RECORD_CONTEXT) private ctx: RecordContext, private api: ApiService, private auth: AuthService, private cdr: ChangeDetectorRef) {}
  ngOnInit(): void {
    this.ctx.record$.pipe(switchMap((p) => {
      this.project = p;
      const [s, e] = [new Date(p.startDate).getTime(), new Date(p.endDate).getTime()];
      this.elapsed = Math.round(Math.min(1, Math.max(0, (Date.now() - s) / Math.max(1, e - s))) * 100);
      this.daysLeft = Math.ceil((e - Date.now()) / 86_400_000);
      this.cdr.markForCheck();
      return this.auth.can('budgets:read') ? this.api.get(`projects/${p._id}/financials`).pipe(catchError(() => of(null))) : of(null);
    }), takeUntil(this.destroy$)).subscribe((c) => {
      this.cost = c;
      const rows: [string, Rec][] = Object.entries(c?.byCategory ?? {});
      this.labels = rows.map(([k]) => humanize(k)); this.series = [{ label: 'Budget', data: rows.map(([, v]) => v.budget) }, { label: 'Actual', data: rows.map(([, v]) => v.actual) }];
      this.cdr.markForCheck();
    });
  }
  ngOnDestroy(): void { this.destroy$.next(); this.destroy$.complete(); }
}
