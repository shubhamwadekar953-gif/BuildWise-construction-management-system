import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnDestroy, OnInit } from '@angular/core';
import { EMPTY, Subject } from 'rxjs';
import { catchError, debounceTime, startWith, switchMap, takeUntil } from 'rxjs/operators';
import { ApiError, Page } from '../../core/models';
import { ApiService } from '../../core/services/api.service';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="stack"><app-page-header title="Audit log" description="Permanent record of who did what, and when."></app-page-header><section class="card"><div class="filters"><input class="control s" type="search" placeholder="Person, record or note" aria-label="Search the audit log" [(ngModel)]="q.search" (ngModelChange)="reset()"><app-ref-select class="p" resource="users" placeholder="Any person" [(ngModel)]="q.user" (ngModelChange)="reset()"></app-ref-select><label class="row-flex small">From<input class="control" type="date" [(ngModel)]="q.from" (ngModelChange)="reset()"></label><label class="row-flex small">To<input class="control" type="date" [(ngModel)]="q.to" (ngModelChange)="reset()"></label></div>
    <app-error *ngIf="error" [message]="error" (retry)="load$.next()"></app-error><app-skeleton *ngIf="!page && !error"></app-skeleton><ng-container *ngIf="page as p"><div class="table-wrap" *ngIf="p.items.length; else none"><table class="table"><thead><tr><th>When</th><th>Person</th><th>Action</th><th>Record</th><th>Details</th><th>IP address</th></tr></thead><tbody><tr *ngFor="let a of p.items"><td class="num nowrap">{{ a.createdAt | day: true }}</td><td>{{ a.userName }}</td><td>{{ a.action | humanize }}</td><td>{{ a.label || '–' }}<div class="small muted">{{ a.resource | humanize }}</div></td><td class="small det">{{ a.note }}<span *ngIf="a.action === 'update'">Changed {{ fields(a) }}</span></td><td class="num small">{{ a.ip || '–' }}</td></tr></tbody></table></div><ng-template #none><app-empty icon="history" title="No entries match"></app-empty></ng-template><app-paginator [page]="p.page" [pageSize]="p.pageSize" [total]="p.total" (go)="q.page = $event; load$.next()" (size)="q.pageSize = $event; reset()"></app-paginator></ng-container></section></div>`,
  styles: ['.filters{display:flex;gap:12px;flex-wrap:wrap;padding:14px 20px;border-bottom:1px solid var(--line)}.s{width:240px}.p{width:220px}.filters label .control{width:auto}.det{max-width:320px;overflow-wrap:anywhere}'],
})
export class AuditLogsPage implements OnInit, OnDestroy {
  q: { search: string; user: string | null; from: string; to: string; page: number; pageSize: number } = { search: '', user: null, from: '', to: '', page: 1, pageSize: 50 }; page: Page | null = null; error = ''; readonly load$ = new Subject<void>(); private readonly destroy$ = new Subject<void>();
  constructor(private api: ApiService, private cdr: ChangeDetectorRef) {}
  ngOnInit(): void { this.load$.pipe(debounceTime(250), startWith(undefined), switchMap(() => this.api.list('audit-logs', this.q).pipe(catchError((e: ApiError) => { this.error = e.message; this.cdr.markForCheck(); return EMPTY; }))), takeUntil(this.destroy$)).subscribe((p) => { this.page = p; this.error = ''; this.cdr.markForCheck(); }); }
  ngOnDestroy(): void { this.destroy$.next(); this.destroy$.complete(); }
  reset(): void { this.q.page = 1; this.load$.next(); }
  fields = (a: { changes: { field: string }[] }): string => a.changes.map((c) => c.field.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()).join(', ');
}
