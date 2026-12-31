import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Injector, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { merge, ReplaySubject, Subject } from 'rxjs';
import { debounceTime, filter, finalize, takeUntil } from 'rxjs/operators';
import { ApiError, Rec, TransitionInfo } from '../../core/models';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { SocketService } from '../../core/services/socket.service';
import { BreadcrumbService, ToastService } from '../../core/services/ui.services';
import { DialogService } from '../../shared/components/dialogs';
import { canPreview } from '../../shared/components/list.components';
import { formatDate, refLabel } from '../../shared/pipes/pipes';
import { ColumnDef, FieldDef, FieldSection, RECORD_CONTEXT, RelatedDef, ResourceConfig } from '../../shared/resource-config';
import { samplePicture } from '../../shared/components/photo.components';

const NEGATIVE = new Set(['reject', 'cancel', 'void', 'fail']);

/** Record page: facts, line items, workflow actions, related records, files, comments and history. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
  <app-error *ngIf="error" [message]="error" (retry)="load()"></app-error>
  <section class="card" *ngIf="!record && !error"><app-skeleton [rows]="9"></app-skeleton></section>
  <div class="stack" *ngIf="record as r">
    <app-page-header [title]="title">
      <div meta class="row-flex"><span *ngIf="r.code" class="muted num">{{ r.code }}</span><app-status [value]="r.status"></app-status><app-status *ngIf="overdue" value="overdue"></app-status><app-status *ngIf="r.priority" [value]="r.priority"></app-status></div>
      <button *ngFor="let t of forward; let first = first" class="btn" [class.primary]="first" [disabled]="busy" (click)="run(t)">{{ t.label }}</button>
      <button *ngFor="let t of backward" class="btn danger" [disabled]="busy" (click)="run(t)">{{ t.label }}</button>
      <button *ngIf="config.pdf" class="btn" (click)="pdf()"><app-icon name="picture_as_pdf"></app-icon>PDF</button>
      <a *ngIf="r.canEdit && !config.noEdit" class="btn" routerLink="edit"><app-icon name="edit"></app-icon>Edit</a>
      <button *ngIf="config.qr || r.canDelete" class="icon-btn" [matMenuTriggerFor]="more" aria-label="More actions"><app-icon name="more_vert"></app-icon></button>
      <mat-menu #more="matMenu"><button *ngIf="config.qr" mat-menu-item (click)="qr()">Download QR label</button><button *ngIf="r.canDelete" mat-menu-item (click)="remove()">Delete</button></mat-menu>
    </app-page-header>

    <section *ngIf="keys.length || picture || person" class="card head" [class.pic]="picture">
      <app-photo *ngIf="picture as a" [asset]="a" ratio="3 / 2" [eager]="true" [alt]="(r.category | humanize) + ', sample picture'"></app-photo><app-avatar *ngIf="person" [name]="title"></app-avatar>
      <dl class="keys"><div *ngFor="let k of keys"><dt>{{ k.label }}</dt><dd class="num"><a *ngIf="keyLink(k) as link; else plain" [routerLink]="link">{{ r | cell: k.key:k.type }}</a><ng-template #plain>{{ (r | cell: k.key:k.type) || '–' }}</ng-template></dd></div></dl></section>

    <div class="layout" [class.single]="!side">
      <div class="stack main">
        <section *ngIf="previewable" class="card sheet"><div class="card-head"><h2>{{ r.file.name }}</h2><button class="btn sm" (click)="file(r.file)"><app-icon name="download"></app-icon>Download original</button></div><app-photo [src]="'files/' + r.file._id + '/preview'" ratio="1800 / 1120" fit="contain" [eager]="true" [alt]="'Preview of ' + title"></app-photo></section>
        <section *ngIf="r.workflowLog?.length" class="card"><div class="card-head"><h2>Approval and progress trail</h2></div><app-trail class="card-body" [record]="r"></app-trail></section>
        <ng-container *ngFor="let e of config.extras"><ng-container *ngComponentOutlet="e; injector: injector"></ng-container></ng-container>
        <section class="card" *ngFor="let s of facts"><div class="card-head"><h2>{{ s.title }}</h2></div>
          <dl><ng-container *ngFor="let f of s.fields"><div [class.wide]="f.wide || f.type === 'textarea' || f.type === 'multiref'"><dt>{{ f.label }}</dt><dd><ng-container [ngSwitch]="f.type">
            <ng-container *ngSwitchCase="'ref'"><a *ngIf="linkTo(f, r[f.key]) as link; else plainRef" [routerLink]="link">{{ r[f.key] | refLabel }}</a><ng-template #plainRef>{{ (r[f.key] | refLabel) || '–' }}</ng-template></ng-container>
            <ng-container *ngSwitchCase="'multiref'">{{ (r[f.key] | refLabel) || '–' }}</ng-container>
            <ng-container *ngSwitchCase="'money'"><span class="num">{{ r[f.key] | money }}</span></ng-container>
            <ng-container *ngSwitchCase="'percent'"><span class="num">{{ r[f.key] ?? 0 }}%</span></ng-container>
            <ng-container *ngSwitchCase="'number'"><span class="num">{{ r[f.key] ?? '–' }}</span></ng-container>
            <ng-container *ngSwitchCase="'date'">{{ (r[f.key] | day) || '–' }}</ng-container><ng-container *ngSwitchCase="'datetime'">{{ (r[f.key] | day: true) || '–' }}</ng-container>
            <ng-container *ngSwitchCase="'select'">{{ (r[f.key] | humanize) || '–' }}</ng-container><ng-container *ngSwitchCase="'bool'">{{ r[f.key] ? 'Yes' : 'No' }}</ng-container>
            <ng-container *ngSwitchCase="'tags'">{{ (r[f.key] || []).join(', ') || '–' }}</ng-container>
            <ng-container *ngSwitchCase="'file'"><button *ngIf="r[f.key]" class="btn sm" (click)="file(r[f.key])"><app-icon name="download"></app-icon>{{ r[f.key].name }}</button></ng-container>
            <ng-container *ngSwitchDefault><span class="pre">{{ r[f.key] || '–' }}</span></ng-container></ng-container></dd></div></ng-container></dl></section>
        <section class="card" *ngFor="let f of lineFields"><div class="card-head"><h2>{{ f.label }}</h2></div>
          <div class="table-wrap" *ngIf="r[f.key]?.length; else noLines"><table class="table"><thead><tr><th *ngFor="let c of f.columns" [class.right]="numeric(c)">{{ c.label }}</th><th *ngIf="f.priced" class="right">Amount</th></tr></thead>
            <tbody><tr *ngFor="let l of r[f.key]"><td *ngFor="let c of f.columns" [class.right]="numeric(c)"><ng-container [ngSwitch]="c.type"><ng-container *ngSwitchCase="'ref'">{{ l[c.key] | refLabel }}</ng-container><ng-container *ngSwitchCase="'money'">{{ l[c.key] | money }}</ng-container><ng-container *ngSwitchCase="'date'">{{ l[c.key] | day }}</ng-container><app-status *ngSwitchCase="'select'" [value]="c.key === 'unit' || c.key === 'category' ? null : l[c.key]"></app-status><ng-container *ngSwitchCase="'bool'">{{ l[c.key] ? 'Yes' : 'No' }}</ng-container><ng-container *ngSwitchDefault>{{ l[c.key] ?? '–' }}</ng-container></ng-container><ng-container *ngIf="c.key === 'unit' || c.key === 'category'">{{ l[c.key] | humanize }}</ng-container></td><td *ngIf="f.priced" class="right">{{ l.amount | money }}</td></tr></tbody></table></div>
          <ng-template #noLines><p class="card-body muted">None added.</p></ng-template>
          <dl *ngIf="r.total !== undefined && (f.priced || f.key === 'lines')" class="totals num"><dt>Subtotal</dt><dd>{{ r.subtotal | money }}</dd><ng-container *ngIf="f.priced"><dt>Tax</dt><dd>{{ r.taxTotal | money }}</dd></ng-container><dt class="strong">Total</dt><dd class="strong">{{ r.total | money }}</dd><ng-container *ngIf="r.balance !== undefined"><dt>Paid</dt><dd>{{ r.paidAmount | money }}</dd><dt class="strong">Balance due</dt><dd class="strong">{{ r.balance | money }}</dd></ng-container></dl></section>
        <section class="card" *ngIf="relatedTabs.length"><div class="tabs" role="tablist"><button *ngFor="let t of relatedTabs" role="tab" [attr.aria-selected]="t === related" [class.active]="t === related" (click)="showRelated(t)">{{ t.title }}</button></div>
          <app-skeleton *ngIf="!relatedRows" [rows]="3"></app-skeleton><ng-container *ngIf="relatedRows"><app-table *ngIf="relatedRows.length; else noneRelated" [linkBase]="'/' + related!.resource" [columns]="related!.columns" [rows]="relatedRows" (rowOpen)="openRelated($event)"></app-table><ng-template #noneRelated><p class="card-body muted">No {{ related!.title.toLowerCase() }} for this record.</p></ng-template>
          <p class="card-body more"><a [routerLink]="['/', related!.resource]" [queryParams]="relatedQuery">Open in {{ related!.title.toLowerCase() }}</a></p></ng-container></section>
      </div>
      <aside class="card" *ngIf="side"><div class="tabs" role="tablist"><button *ngFor="let t of sideTabs" role="tab" [attr.aria-selected]="t === side" [class.active]="t === side" (click)="side = t">{{ t }}</button></div><div class="card-body" [ngSwitch]="side">
        <app-comments *ngSwitchCase="'Comments'" [resource]="config.key" [id]="r._id"></app-comments><app-attachments *ngSwitchCase="'Files'" [resource]="config.key" [id]="r._id" [canAdd]="canAttach"></app-attachments>
        <app-versions *ngSwitchCase="'Versions'" [resource]="config.key" [id]="r._id" [canAdd]="canUpdate && r.status !== 'superseded'"></app-versions><app-history *ngSwitchCase="'History'" [resource]="config.key" [id]="r._id" [version]="r.updatedAt"></app-history></div></aside>
    </div>
  </div>`,
  styles: [`.head{display:flex;gap:20px;align-items:center;padding:14px 16px}.head.pic{padding:0 16px 0 0;overflow:hidden}.head app-photo{width:228px;flex:none}.head app-avatar{width:56px;height:56px;font-size:19px;border-radius:5px}.keys{flex:1;display:grid!important;grid-template-columns:repeat(auto-fit,minmax(130px,1fr))!important;gap:12px 20px!important;padding:0!important}.head .keys dd{font-weight:600;font-size:14.5px}.sheet{overflow:hidden}@media(max-width:640px){.head.pic{flex-direction:column;align-items:stretch;padding:0 0 14px}.head.pic app-photo{width:100%}.head.pic .keys{padding:0 16px!important}}.layout{display:grid;gap:var(--gap);grid-template-columns:minmax(0,1fr);align-items:start}@media(min-width:1180px){.layout:not(.single){grid-template-columns:minmax(0,1fr) 340px}}.main{align-content:start}
    dl:not(.totals){display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:14px 24px;padding:14px 16px}.wide{grid-column:1/-1}dt{font-size:12.5px;color:var(--ink-2)}dd{margin-top:2px;overflow-wrap:anywhere}.pre{white-space:pre-wrap}.totals{display:grid;grid-template-columns:auto auto;justify-content:end;gap:4px 32px;padding:12px 16px;border-top:1px solid var(--line)}.totals dt{font-size:14px}.totals dt.strong{color:var(--ink)}.totals dd{text-align:right;margin:0}.more{padding-top:10px;padding-bottom:12px;border-top:1px solid var(--line)}`],
})
export class ResourceDetailPage implements OnInit, OnDestroy {
  readonly config: ResourceConfig = this.route.snapshot.data['config'];
  record: Rec = null; error = ''; busy = false; title = ''; facts: FieldSection[] = []; lineFields: FieldDef[] = []; related: RelatedDef | null = null; relatedRows: Rec[] | null = null; relatedTabs: RelatedDef[] = []; side: string | null = null; sideTabs: string[] = [];
  keys: ColumnDef[] = []; picture: string | null = null; person = false; previewable = false;
  private id = '';
  private readonly record$ = new ReplaySubject<Rec>(1);
  private readonly destroy$ = new Subject<void>(); private readonly another$ = new Subject<void>();
  readonly injector = Injector.create({ providers: [{ provide: RECORD_CONTEXT, useValue: { record$: this.record$.asObservable(), reload: () => this.load() } }], parent: this.parent });
  constructor(private route: ActivatedRoute, private router: Router, private api: ApiService, private auth: AuthService, private toast: ToastService, private dialogs: DialogService, private crumbs: BreadcrumbService, private socket: SocketService, private cdr: ChangeDetectorRef, private parent: Injector) {}

  private get subject(): string { return this.config.permission ?? this.config.key; }
  get canUpdate(): boolean { return this.auth.can(`${this.subject}:update`); }
  get canAttach(): boolean { return this.canUpdate || (this.auth.isClient && this.auth.can(`${this.subject}:create`)); }
  get forward(): TransitionInfo[] { return this.record.availableTransitions.filter((t: TransitionInfo) => !NEGATIVE.has(t.name)); }
  get backward(): TransitionInfo[] { return this.record.availableTransitions.filter((t: TransitionInfo) => NEGATIVE.has(t.name)); }
  get overdue(): boolean { const r = this.record; const due = r.dueDate ?? r.expectedDate; return !!due && new Date(due).getTime() < Date.now() - 86_400_000 && ['issued', 'partially_paid', 'todo', 'in_progress', 'review', 'blocked', 'ordered', 'partially_received', 'open', 'investigating'].includes(r.status); }
  get relatedQuery(): Rec { return { [this.related!.param]: this.id }; }
  numeric = (c: FieldDef): boolean => ['money', 'number', 'percent'].includes(c.type ?? '');

  ngOnInit(): void {
    const client = this.auth.isClient;
    const talk = !client || ['complaints', 'support'].includes(this.config.key);
    this.sideTabs = [...(this.config.versions ? ['Versions'] : []), ...(this.config.comments !== false && talk ? ['Comments'] : []), ...(this.config.attachments !== false && !this.config.versions && talk ? ['Files'] : []), ...(client ? [] : ['History'])];
    this.side = this.sideTabs[0] ?? null;
    this.relatedTabs = client ? [] : (this.config.related ?? []).filter((r) => this.auth.can(r.permission ?? `${r.resource}:read`));
    this.route.paramMap.pipe(takeUntil(this.destroy$)).subscribe((p) => { this.id = p.get('id')!; this.another$.next(); this.record = null; this.load(); if (this.relatedTabs[0]) this.showRelated(this.relatedTabs[0]); });
    this.socket.changesOf(this.config.key).pipe(filter((e) => e.id === this.id && e.action !== 'comment' && !this.busy), debounceTime(400), takeUntil(this.destroy$)).subscribe((e) => { if (e.action !== 'deleted') this.load(); });
  }
  ngOnDestroy(): void { this.destroy$.next(); this.destroy$.complete(); }

  load(): void {
    this.error = '';
    this.api.watch(`${this.config.key}/${this.id}`).pipe(takeUntil(merge(this.another$, this.destroy$))).subscribe({
      next: (r) => {
        this.record = r;
        const t = r[this.config.titleKey];
        this.title = (typeof t === 'object' ? refLabel(t) : this.config.titleKey === 'date' ? `${this.config.singular}, ${formatDate(t)}` : this.config.titleKey === 'type' ? `${String(t).replace(/^\w/, (c) => c.toUpperCase())} ${this.config.singular.toLowerCase()}` : t) || this.config.singular;
        this.crumbs.setLeaf(r.code ?? this.title);
        const c = this.config;
        // Values that do not apply to this record (a client on a vendor bill) are left out of the strip.
        this.keys = (c.highlights ?? []).filter((k) => this.auth.can(c.sections.flatMap((x) => x.fields).find((f) => f.key === k.key)?.permission) && r[k.key] !== undefined && r[k.key] !== null && r[k.key] !== '');
        this.picture = c.cards?.layout === 'photo' ? samplePicture(c.cards.folder!, r) : null; this.person = c.cards?.layout === 'person'; this.previewable = canPreview(r.file);
        const top = new Set(this.keys.map((k) => k.key));
        const shown = (f: FieldDef) => !top.has(f.key) && f.type !== 'lines' && f.type !== 'password' && f.key !== this.config.titleKey && this.auth.can(f.permission) && (!f.showIf || f.showIf(r)) && !(this.auth.isClient && r[f.key] === undefined);
        this.facts = [...this.config.sections, ...(this.config.derived ? [{ title: 'Record', fields: this.config.derived }] : [])].map((s) => ({ title: s.title || 'Details', fields: s.fields.filter(shown) })).filter((s) => s.fields.length);
        this.lineFields = this.config.sections.flatMap((s) => s.fields).filter((f) => f.type === 'lines');
        this.record$.next(r);
        this.cdr.markForCheck();
      },
      error: (e: ApiError) => { this.error = e.message; if (e.status === 403 || e.status === 404) this.record = null; this.cdr.markForCheck(); },
    });
  }
  linkTo(f: FieldDef, v: Rec): string[] | null { return v?._id && f.ref && f.ref !== 'roles' && this.auth.can(`${f.ref}:read`) ? ['/', f.ref, v._id] : null; }
  keyLink(k: ColumnDef): string[] | null { const f = k.type === 'ref' ? [...this.config.sections.flatMap((s) => s.fields), ...(this.config.derived ?? [])].find((x) => x.key === k.key) : undefined; return f ? this.linkTo(f, this.record[k.key]) : null; }
  showRelated(t: RelatedDef): void { this.related = t; this.relatedRows = null; this.api.watchList(t.resource, { [t.param]: this.id, pageSize: 10 }).pipe(takeUntil(merge(this.another$, this.destroy$))).subscribe((p) => { if (this.related === t) { this.relatedRows = p.items; this.cdr.markForCheck(); } }); }
  openRelated(r: Rec): void { void this.router.navigate(['/', this.related!.resource, r._id]); }

  run(t: TransitionInfo): void {
    const ask = this.dialogs.ask({ title: `${t.label}?`, message: `${this.record.code ?? this.title} will move to "${t.to.replace(/_/g, ' ')}".`, confirm: t.label, danger: NEGATIVE.has(t.name), note: t.noteRequired ? 'required' : 'optional' });
    ask.subscribe((r) => {
      if (!r) return;
      this.busy = true;
      this.api.transition(this.config.key, this.id, t.name, r).pipe(finalize(() => { this.busy = false; this.cdr.markForCheck(); })).subscribe({
        next: (u) => { this.toast.success(`Status is now "${String(u.status).replace(/_/g, ' ')}"`); this.load(); }, error: (e: ApiError) => { if (e.status === 422) this.toast.error(e.errors[0]?.message ?? e.message); this.load(); },
      });
    });
  }
  remove(): void {
    this.dialogs.confirm(`Delete ${this.config.singular.toLowerCase()}?`, `${this.record.code ?? this.title} will be removed from every list.`, 'Delete', true).subscribe((ok) => ok && this.api.delete(`${this.config.key}/${this.id}`).subscribe(() => { this.toast.success(`${this.config.singular} deleted`); void this.router.navigate(['..'], { relativeTo: this.route }); }));
  }
  pdf(): void { this.api.download(`${this.config.key}/${this.id}/pdf`).subscribe(); }
  qr(): void { this.api.download(`${this.config.key}/${this.id}/qr`, {}, `${this.record.code}.png`).subscribe(); }
  file(f: Rec): void { this.api.download(`files/${f._id}`, {}, f.name).subscribe(); }
}
