import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute, Params, Router } from '@angular/router';
import { combineLatest, merge, of, Subject } from 'rxjs';
import { catchError, debounceTime, distinctUntilChanged, finalize, map, startWith, switchMap, takeUntil, tap } from 'rxjs/operators';
import { ApiError, Page, Rec, Stats } from '../../core/models';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { SocketService } from '../../core/services/socket.service';
import { ResourceConfig } from '../../shared/resource-config';

/** Searchable, filterable, sortable list for any resource. All state lives in the URL, so views can be shared and restored. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
  <div class="stack">
    <app-page-header [title]="config.title" [description]="config.description">
      <a *ngFor="let v of config.views" class="btn" [routerLink]="v.link"><app-icon [name]="v.icon"></app-icon>{{ v.label }}</a>
      <div *ngIf="config.cards" class="seg" role="group" aria-label="View"><button (click)="setView('cards')" [class.on]="cards" [attr.aria-pressed]="cards" aria-label="Show as cards" matTooltip="Cards"><app-icon name="grid_view" [size]="18"></app-icon></button><button (click)="setView('table')" [class.on]="!cards" [attr.aria-pressed]="!cards" aria-label="Show as table" matTooltip="Table"><app-icon name="table_rows" [size]="18"></app-icon></button></div>
      <button class="btn" [matMenuTriggerFor]="exportMenu" [disabled]="exporting || !page?.total"><app-icon name="download"></app-icon>{{ exporting ? 'Preparing…' : 'Export' }}</button>
      <mat-menu #exportMenu="matMenu"><button mat-menu-item (click)="export('xlsx')">Excel workbook</button><button mat-menu-item (click)="export('pdf')">PDF document</button></mat-menu>
      <a *ngIf="canCreate" class="btn primary" [routerLink]="['/', config.key, 'new']"><app-icon name="add"></app-icon>{{ config.createLabel || 'New ' + config.singular.toLowerCase() }}</a>
    </app-page-header>

    <app-list-insight *ngIf="stats && config.insight" [config]="config" [stats]="stats" [query]="q" (pick)="patch($event)"></app-list-insight>
    <div class="summary" *ngIf="stats && stats.byStatus.length && !config.insight?.pipeline">
      <button (click)="patch({ status: null })" [class.on]="!q['status']"><b class="num">{{ statusTotal }}</b> All</button>
      <button *ngFor="let s of stats.byStatus" (click)="patch({ status: s.status })" [class.on]="q['status'] === s.status"><b class="num">{{ s.count }}</b> {{ s.status | humanize }}</button>
      <span *ngIf="stats.amount !== null && config.amountLabel" class="amount"><span class="muted">{{ config.amountLabel }}</span>&ngsp;<b class="num">{{ stats.amount | money }}</b></span>
    </div>

    <section class="card">
      <form class="filters" [class.shut]="!more" (ngSubmit)="search$.next(box.value)" role="search">
        <div class="search"><app-icon name="search" [size]="18"></app-icon><input #box class="control" type="search" [value]="q['search'] || ''" (input)="search$.next(box.value)" [placeholder]="config.searchHint || 'Search ' + config.title.toLowerCase()" [attr.aria-label]="'Search ' + config.title"></div>
        <button *ngIf="config.filters?.length || config.dateFilter" type="button" class="btn more" (click)="more = !more" [attr.aria-expanded]="more"><app-icon name="tune" [size]="18"></app-icon>Filters</button>
        <ng-container *ngFor="let f of config.filters">
          <select *ngIf="f.options" class="control" [attr.aria-label]="f.label" (change)="patch(pair(f.key, $any($event.target).value))"><option value="">{{ f.label }}: any</option><option *ngFor="let o of f.options" [value]="o" [selected]="q[f.key] === o">{{ o | humanize }}</option></select>
          <app-ref-select *ngIf="f.ref" class="ref" [resource]="f.ref" [placeholder]="f.label" [ngModel]="q[f.key]" [name]="f.key" (ngModelChange)="patch(pair(f.key, $event))"></app-ref-select>
        </ng-container>
        <ng-container *ngIf="config.dateFilter"><div class="range"><label class="date"><span class="small muted">{{ config.dateFilter }} from</span><input class="control" type="date" [value]="q['from'] || ''" (change)="patch({ from: $any($event.target).value })"></label><label class="date"><span class="small muted">to</span><input class="control" type="date" [value]="q['to'] || ''" (change)="patch({ to: $any($event.target).value })"></label></div></ng-container>
        <button *ngIf="filtered" type="button" class="btn quiet sm" (click)="reset()">Clear filters</button>
      </form>
      <mat-progress-bar *ngIf="loading && page" mode="indeterminate"></mat-progress-bar>
      <app-skeleton *ngIf="loading && !page"></app-skeleton>
      <app-error *ngIf="error" [message]="error" (retry)="reload$.next()"></app-error>
      <ng-container *ngIf="page && !error">
        <div *ngIf="page.items.length && cards" class="cards"><app-record-cards [config]="config" [rows]="page.items"></app-record-cards></div>
        <app-table *ngIf="page.items.length && !cards" [linkBase]="'/' + config.key" [columns]="config.columns" [rows]="page.items" [sort]="q['sort'] || ''" (sortChange)="patch({ sort: $event })" (rowOpen)="open($event)"></app-table>
        <app-empty *ngIf="!page.items.length" [icon]="config.icon" [title]="filtered ? 'No matching records' : 'No ' + config.title.toLowerCase() + ' yet'" [text]="filtered ? 'Change or clear the filters to see more.' : config.emptyHint"><a *ngIf="canCreate && !filtered" class="btn primary sm" [routerLink]="['/', config.key, 'new']">{{ config.createLabel || 'New ' + config.singular.toLowerCase() }}</a></app-empty>
        <app-paginator *ngIf="page.total" [page]="page.page" [pageSize]="page.pageSize" [total]="page.total" (go)="patch({ page: $event }, false)" (size)="patch({ pageSize: $event })"></app-paginator>
      </ng-container>
    </section>
  </div>`,
  styles: [`.summary{display:flex;flex-wrap:wrap;gap:4px;align-items:center}.summary button{border:1px solid transparent;background:none;padding:5px 11px;border-radius:var(--radius);cursor:pointer;color:var(--ink-2)}.summary button:hover{background:var(--hover)}.summary .on{background:var(--surface);border-color:var(--line-strong);color:var(--ink)}.amount{margin-left:auto}
    .cards{padding:16px;background:var(--surface-2)}.filters{display:flex;flex-wrap:wrap;gap:10px;padding:12px 16px;align-items:center;border-bottom:1px solid var(--line)}.filters select{width:auto;max-width:220px}.search{position:relative;flex:1 1 220px;max-width:340px}.search app-icon{position:absolute;left:10px;top:10px;color:var(--ink-3)}.search input{padding-left:34px}.ref{width:210px}.date{display:flex;align-items:center;gap:6px}.date input{width:auto}.range{display:flex;gap:6px 10px;flex-wrap:nowrap}@media(max-width:600px){.range{flex-wrap:wrap}}.more{display:none}@media(max-width:640px){.search{max-width:none;flex:1 1 160px}.more{display:inline-flex}.shut select,.shut .ref,.shut .range{display:none}.filters select,.ref{max-width:none;width:100%;flex-basis:100%}.cards{padding:12px}.amount{margin-left:0;flex-basis:100%;padding-left:11px}}`],
})
export class ResourceListPage implements OnInit, OnDestroy {
  readonly config: ResourceConfig = this.route.snapshot.data['config'];
  /** Filters start folded on a phone. */
  more = false;
  q: Params = {}; page: Page | null = null; stats: Stats | null = null; loading = true; error = ''; exporting = false; cards = false;
  readonly search$ = new Subject<string>(); readonly reload$ = new Subject<void>();
  private readonly destroy$ = new Subject<void>();
  constructor(private route: ActivatedRoute, private router: Router, private api: ApiService, private auth: AuthService, private socket: SocketService, private cdr: ChangeDetectorRef) {}

  get canCreate(): boolean { return !this.config.noCreate && this.auth.can(`${this.config.permission ?? this.config.key}:create`); }
  get filtered(): boolean { return Object.entries(this.q).some(([k, v]) => v && !['page', 'pageSize', 'sort'].includes(k)); }
  get statusTotal(): number { return this.stats?.byStatus.reduce((a, s) => a + s.count, 0) ?? 0; }
  private get breakdown(): Params { const i = this.config.insight; return { group: i?.split?.key, due: i?.due?.key, trend: i?.trend ? true : undefined }; }
  setView(v: 'cards' | 'table'): void { this.cards = v === 'cards'; localStorage.setItem(`bw.view.${this.config.key}`, v); }
  pair = (key: string, value: unknown): Params => ({ [key]: value });

  ngOnInit(): void {
    this.cards = !!this.config.cards && (localStorage.getItem(`bw.view.${this.config.key}`) ?? 'cards') === 'cards';
    this.search$.pipe(debounceTime(300), distinctUntilChanged(), takeUntil(this.destroy$)).subscribe((s) => this.patch({ search: s.trim() }));
    const live$ = this.socket.changesOf(this.config.key).pipe(debounceTime(600), map(() => undefined));
    this.route.queryParams.pipe(
      tap((q) => { this.q = q; }),
      switchMap(() => merge(this.reload$, live$).pipe(startWith(undefined))),
      tap(() => { this.loading = true; this.error = ''; this.cdr.markForCheck(); }),
      switchMap(() => {
        const { page: _p, pageSize: _s, sort: _o, status: _t, ...scope } = this.q;
        // Status counts ignore the active status so every tab keeps its number.
        return combineLatest([this.api.watchList(this.config.key, this.q), this.api.watchStats(this.config.key, { ...scope, ...this.breakdown }).pipe(catchError(() => of(null)))]).pipe(catchError((e: ApiError) => { this.error = e.message; return of(null); }));
      }),
      takeUntil(this.destroy$),
    ).subscribe((r) => { this.loading = false; if (r) [this.page, this.stats] = r; this.cdr.markForCheck(); });
  }
  ngOnDestroy(): void { this.destroy$.next(); this.destroy$.complete(); }

  patch(changes: Params, resetPage = true): void {
    const queryParams: Params = { ...changes, ...(resetPage ? { page: null } : {}) };
    for (const k of Object.keys(queryParams)) if (queryParams[k] === '') queryParams[k] = null;
    void this.router.navigate([], { relativeTo: this.route, queryParams, queryParamsHandling: 'merge' });
  }
  reset(): void { void this.router.navigate([], { relativeTo: this.route, queryParams: {} }); }
  open(r: Rec): void { void this.router.navigate(['/', this.config.key, r._id]); }
  export(format: string): void {
    this.exporting = true;
    const { page: _p, pageSize: _s, ...rest } = this.q;
    this.api.download(`${this.config.key}/export`, { ...rest, format }).pipe(finalize(() => { this.exporting = false; this.cdr.markForCheck(); })).subscribe();
  }
}
