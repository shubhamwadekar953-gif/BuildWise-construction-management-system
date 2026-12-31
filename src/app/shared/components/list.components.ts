import { ChangeDetectionStrategy, ChangeDetectorRef, Component, EventEmitter, Input, OnChanges, Output } from '@angular/core';
import { catchError } from 'rxjs/operators';
import { of } from 'rxjs';
import { Rec, Stats } from '../../core/models';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { humanize, refLabel } from '../pipes/pipes';
import { ColumnDef, ResourceConfig } from '../resource-config';
import { ChartSeries } from './chart.component';
import { samplePicture } from './photo.components';

const PREVIEW = /^image\//;
const FILE_ICONS: [RegExp, string][] = [[/pdf/, 'picture_as_pdf'], [/sheet|csv/, 'table_chart'], [/word/, 'article'], [/presentation/, 'slideshow'], [/acad|dxf/, 'architecture']];
export const fileIcon = (mime?: string): string => FILE_ICONS.find(([r]) => r.test(mime ?? ''))?.[1] ?? 'description';
export const canPreview = (file: Rec): boolean => !!file?._id && PREVIEW.test(file.mime ?? '');

/** Records as cards: pictures for things, initials for people, page previews for documents. */
@Component({
  selector: 'app-record-cards', changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="card-grid" [class.people]="layout === 'person'"><ng-container *ngFor="let r of rows; trackBy: id"><app-project-card *ngIf="layout === 'project'; else other" [project]="r"></app-project-card>
    <ng-template #other><a class="card item" [class.person]="layout === 'person'" [routerLink]="['/', config.key, r._id]">
      <app-photo *ngIf="layout === 'photo'" [asset]="sample(config.cards!.folder!, r)" ratio="16 / 9" [alt]="(r.category | humanize) + ', sample picture'"></app-photo>
      <ng-container *ngIf="layout === 'sheet'"><app-photo *ngIf="previewable(r); else page" class="sheet" [src]="'files/' + r.file._id + '/preview'" ratio="16 / 10" fit="contain" [alt]="'Preview of ' + title(r)"></app-photo><ng-template #page><div class="page"><app-icon [name]="iconOf(r)" [size]="34"></app-icon><span class="small">{{ ext(r) }}</span></div></ng-template></ng-container>
      <div class="b"><div class="top"><app-avatar *ngIf="layout === 'person'" [name]="title(r)"></app-avatar><div class="grow"><h3 class="truncate" [title]="title(r)">{{ title(r) }}</h3><p *ngIf="config.cards!.sub as s" class="small muted truncate">{{ (r | cell: s.key:s.type) || '–' }}</p></div><app-status [value]="r.status"></app-status></div>
        <dl class="facts"><ng-container *ngFor="let f of facts"><dt>{{ f.label }}</dt><dd [class.tone-bad]="late(r, f)">{{ (r | cell: f.key:f.type) || '–' }}</dd></ng-container><ng-container *ngIf="stock"><dt>In stock</dt><dd [class.tone-bad]="low(r)">{{ stock.get(r._id) || 0 | number }} {{ r.unit | humanize }}</dd></ng-container></dl></div></a></ng-template></ng-container></div>`,
  styles: [`.people{grid-template-columns:repeat(auto-fill,minmax(min(300px,100%),1fr))}.item{display:block;height:100%;color:var(--ink);overflow:hidden}.item:hover{border-color:var(--line-strong);text-decoration:none;box-shadow:0 2px 10px rgba(15,39,66,.1)}.item:hover h3{color:var(--brand)}.b{padding:12px 14px 14px;display:grid;gap:10px}.top{display:flex;gap:10px;align-items:flex-start}.grow{flex:1;min-width:0}.person app-avatar{width:42px;height:42px;font-size:14px;border-radius:4px}.sheet,.page{border-bottom:1px solid var(--line)}.page{height:84px;display:grid;place-content:center;justify-items:center;gap:4px;background:var(--surface-2);color:var(--ink-3)}`],
})
export class RecordCardsComponent implements OnChanges {
  @Input() config!: ResourceConfig; @Input() rows: Rec[] = []; stock: Map<string, number> | null = null;
  constructor(private api: ApiService, private auth: AuthService, private cdr: ChangeDetectorRef) {}
  readonly sample = samplePicture;
  get layout(): string { return this.config.cards!.layout; }
  get facts(): ColumnDef[] { return this.config.cards!.facts.filter((f) => this.auth.can(f.permission)); }
  id = (_: number, r: Rec): string => r._id;
  previewable = (r: Rec): boolean => canPreview(r.file);
  iconOf = (r: Rec): string => fileIcon(r.file?.mime);
  ext = (r: Rec): string => (r.file?.name ?? '').split('.').pop().toUpperCase();
  title(r: Rec): string { const t = r[this.config.titleKey]; return typeof t === 'object' ? refLabel(t) : String(t ?? r.code); }
  low = (r: Rec): boolean => r.reorderLevel > 0 && (this.stock!.get(r._id) ?? 0) < r.reorderLevel;
  /** Expiry and service dates in the past need attention. */
  late = (r: Rec, f: ColumnDef): boolean => f.type === 'date' && /expiry|nextService/i.test(f.key) && !!r[f.key] && r[f.key].slice(0, 10) < new Date().toISOString().slice(0, 10);
  ngOnChanges(): void {
    if (this.config.key !== 'materials' || this.stock || !this.auth.can('inventory:read')) return;
    this.api.watchList('inventory', { pageSize: 100 }).pipe(catchError(() => of(null))).subscribe((p) => {
      // Totals would be wrong if some balances were on a further page, so then none are shown.
      if (!p || p.total > p.items.length) return;
      this.stock = new Map(); for (const s of p.items) { const k = s.material?._id; this.stock.set(k, (this.stock.get(k) ?? 0) + s.quantity); }
      this.cdr.markForCheck();
    });
  }
}

const month = (m: string): string => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' });

/** Figures above a list: workflow pipeline, breakdown, due dates and monthly trend, whichever the screen needs. */
@Component({
  selector: 'app-list-insight', changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ol *ngIf="steps.length" class="pipe card"><li *ngFor="let s of steps"><button (click)="pick.emit({ status: status === s.key ? null : s.key })" [class.on]="status === s.key" [class.zero]="!s.count" [attr.aria-pressed]="status === s.key"><b class="num">{{ s.count }}</b><span>{{ s.key | humanize }}</span><small *ngIf="money" class="num">{{ s.amount | money: true }}</small></button></li></ol>
    <div class="panels" [class.one]="blocks === 1" *ngIf="blocks">
      <section *ngIf="split.length" class="card"><h2>{{ config.insight!.split!.label }}</h2><ul><li *ngFor="let g of split"><button [disabled]="!canPick" (click)="choose(g.key)" [class.on]="picked === g.key"><span class="truncate">{{ g.key | humanize }}</span><i><b [style.width.%]="g.share"></b></i><span class="num v">{{ byAmount ? (g.amount | money: true) : g.count }}</span></button></li></ul></section>
      <section *ngIf="due.length" class="card"><h2>{{ config.insight!.due!.label }}</h2><dl><div *ngFor="let d of due"><dt>{{ d.label }}</dt><dd class="num" [ngClass]="d.count ? d.tone : ''">{{ d.count }}</dd></div></dl></section>
      <section *ngIf="trend.length" class="card"><h2>{{ config.insight!.trend!.label }}</h2><app-chart [title]="config.insight!.trend!.label" axis="Month" [unit]="trendMoney ? 'money' : 'number'" [labels]="months" [series]="trend" [height]="128"></app-chart></section></div>`,
  styles: [`:host{display:grid;gap:var(--gap);grid-template-columns:minmax(0,1fr)}.pipe{display:flex;overflow-x:auto}.pipe li{flex:1 0 auto;min-width:112px;border-right:1px solid var(--line);position:relative}.pipe li:last-child{border:0}.pipe button{width:100%;height:100%;display:grid;gap:1px;align-content:start;text-align:left;border:0;background:none;padding:10px 14px;cursor:pointer;border-bottom:2px solid transparent}.pipe button:hover{background:var(--hover)}.pipe .on{border-bottom-color:var(--brand);background:var(--brand-soft)}.pipe b{font-size:18px;font-weight:600}.pipe .zero b{color:var(--ink-3);font-weight:500}.pipe span{font-size:12.5px;color:var(--ink-2)}.pipe small{color:var(--ink-3)}
    .panels{display:grid;gap:var(--gap);grid-template-columns:repeat(auto-fit,minmax(min(330px,100%),1fr))}.one section{max-width:none}section{padding:12px 16px 14px}h2{margin-bottom:8px}ul{display:grid;gap:1px}ul button{display:grid;grid-template-columns:112px minmax(40px,1fr) auto;gap:10px;align-items:center;width:100%;border:0;background:none;padding:3px 6px;margin:0 -6px;border-radius:3px;text-align:left;font-size:12.5px;cursor:pointer;color:var(--ink)}ul button:disabled{cursor:default}ul button:not(:disabled):hover{background:var(--hover)}ul .on{background:var(--brand-soft)}i{height:8px;border-radius:2px;display:block}i b{display:block;height:100%;min-width:2px;background:var(--s1);border-radius:0 2px 2px 0}.v{min-width:44px;text-align:right}dl{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}dl div{display:flex;flex-direction:column-reverse;justify-content:flex-end}dt{font-size:12.5px;color:var(--ink-2)}dd{font-size:20px;font-weight:600;color:var(--ink)}dd.bad{color:var(--bad)}dd.warn{color:var(--warn)}@media(max-width:480px){dl{grid-template-columns:repeat(2,minmax(0,1fr))}}`],
})
export class ListInsightComponent implements OnChanges {
  @Input() config!: ResourceConfig; @Input() stats: Stats | null = null; @Input() query: Rec = {}; @Output() pick = new EventEmitter<Rec>();
  steps: { key: string; count: number; amount: number }[] = []; split: { key: string; count: number; amount: number; share: number }[] = []; due: { label: string; count: number; tone: string }[] = []; months: string[] = []; trend: ChartSeries[] = []; money = false; byAmount = false; trendMoney = false;
  get status(): string { return this.query['status'] ?? ''; }
  get picked(): string { return this.query[this.config.insight?.split?.key ?? ''] ?? ''; }
  get canPick(): boolean { return !!this.config.filters?.some((f) => f.key === this.config.insight?.split?.key); }
  get blocks(): number { return +!!this.split.length + +!!this.due.length + +!!this.trend.length; }
  ngOnChanges(): void {
    const i = this.config.insight; const s = this.stats; if (!i || !s) return;
    this.money = s.amount !== null && !!this.config.amountLabel;
    this.steps = (i.pipeline ?? []).map((key) => { const x = s.byStatus.find((b) => b.status === key); return { key, count: x?.count ?? 0, amount: x?.amount ?? 0 }; });
    this.byAmount = i.split?.by === 'amount' && s.amount !== null;
    const v = (g: { count: number; amount: number }) => (this.byAmount ? g.amount : g.count);
    const groups = [...(s.groups ?? [])].sort((a, b) => v(b) - v(a)); const top = Math.max(1, ...groups.map(v));
    this.split = groups.length > 1 || this.picked ? groups.slice(0, 7).map((g) => ({ ...g, share: (v(g) / top) * 100 })) : [];
    this.due = i.due && s.due && s.total ? [{ label: i.due.passed, count: s.due.passed, tone: 'bad' }, { label: 'Within 30 days', count: s.due.in30, tone: 'warn' }, { label: '30 to 90 days', count: s.due.in90, tone: '' }, { label: 'Later', count: s.due.later, tone: '' }] : [];
    this.trendMoney = i.trend?.by === 'amount' && s.amount !== null;
    const t = s.trend ?? []; this.trend = i.trend && t.some((m) => m.count) ? [{ label: humanize(this.trendMoney ? 'Value' : 'Records'), data: t.map((m) => (this.trendMoney ? m.amount : m.count)) }] : [];
    this.months = t.map((m) => month(m.month));
  }
  choose(key: string): void { this.pick.emit({ [this.config.insight!.split!.key]: this.picked === key ? null : key }); }
}
