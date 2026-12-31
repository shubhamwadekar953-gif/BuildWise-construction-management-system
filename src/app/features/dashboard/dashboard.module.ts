import { ChangeDetectionStrategy, ChangeDetectorRef, Component, NgModule, OnDestroy, OnInit } from '@angular/core';
import { RouterModule } from '@angular/router';
import { of, merge, Subject } from 'rxjs';
import { catchError, debounceTime, startWith, switchMap, takeUntil } from 'rxjs/operators';
import { ApiError, DashboardKind, Rec } from '../../core/models';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { SocketService } from '../../core/services/socket.service';
import { SharedModule } from '../../shared/shared.module';
import { AccountantDashboardComponent, AdminDashboardComponent, ApprovalListComponent, BudgetListComponent, ClientDashboardComponent, EventListComponent, FeaturedComponent, FigureComponent, FleetComponent, ManagerDashboardComponent, PhotoStripComponent, ProjectCardsComponent, RiskListComponent, SiteDashboardComponent, StockListComponent, TaskListComponent } from './dashboards';

/** Picks the dashboard for the signed-in role and keeps it current while records change. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="stack"><app-page-header [title]="greeting" [description]="today"></app-page-header><app-error *ngIf="error" [message]="error" (retry)="reload$.next()"></app-error><section class="card" *ngIf="!view && !error"><app-skeleton [rows]="10"></app-skeleton></section>
    <ng-container *ngIf="view as v" [ngSwitch]="v.kind"><app-admin-dashboard *ngSwitchCase="'admin'" [data]="v.data"></app-admin-dashboard><app-manager-dashboard *ngSwitchCase="'project_manager'" [data]="v.data"></app-manager-dashboard><app-site-dashboard *ngSwitchCase="'site_engineer'" [data]="v.data"></app-site-dashboard><app-accountant-dashboard *ngSwitchCase="'accountant'" [data]="v.data"></app-accountant-dashboard><app-client-dashboard *ngSwitchCase="'client'" [data]="v.data"></app-client-dashboard></ng-container></div>`,
})
export class DashboardPage implements OnInit, OnDestroy {
  view: { kind: DashboardKind; data: Rec } | null = null; error = ''; readonly reload$ = new Subject<void>(); private readonly destroy$ = new Subject<void>();
  constructor(private api: ApiService, public auth: AuthService, private socket: SocketService, private cdr: ChangeDetectorRef) {}
  readonly today = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  get greeting(): string { const h = new Date().getHours(); return `Good ${h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening'}, ${this.auth.user?.name.split(' ')[0] ?? ''}`; }
  ngOnInit(): void {
    merge(this.reload$, this.socket.changes$.pipe(debounceTime(3000))).pipe(startWith(undefined), switchMap(() => this.api.watch('dashboard').pipe(catchError((e: ApiError) => { this.error = e.message; return of(null); }))), takeUntil(this.destroy$)).subscribe((v) => { if (v) { this.view = v; this.error = ''; } this.cdr.markForCheck(); });
  }
  ngOnDestroy(): void { this.destroy$.next(); this.destroy$.complete(); }
}

@NgModule({ imports: [SharedModule, RouterModule.forChild([{ path: '', component: DashboardPage }])], declarations: [DashboardPage, AccountantDashboardComponent, AdminDashboardComponent, ApprovalListComponent, BudgetListComponent, ClientDashboardComponent, EventListComponent, FeaturedComponent, FigureComponent, FleetComponent, ManagerDashboardComponent, PhotoStripComponent, ProjectCardsComponent, RiskListComponent, SiteDashboardComponent, StockListComponent, TaskListComponent] })
export class DashboardModule {}
