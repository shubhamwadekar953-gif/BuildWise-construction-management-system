import { ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, OnDestroy, OnInit } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { merge, Subject } from 'rxjs';
import { debounceTime, filter, takeUntil } from 'rxjs/operators';
import { ApiError, ProjectPhoto, Rec } from '../../core/models';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { PhotoService } from '../../core/services/photo.service';
import { SocketService } from '../../core/services/socket.service';
import { BreadcrumbService, ToastService } from '../../core/services/ui.services';
import { DialogService } from '../../shared/components/dialogs';
import { openLightbox, stageLabel } from '../../shared/components/gallery.components';
import { codeColumn, ColumnDef, statusColumn } from '../../shared/resource-config';
import { DOCUMENTS } from '../documents/documents.config';
import { DRAWINGS } from '../drawings/drawings.config';
import { EQUIPMENT } from '../equipment/equipment.config';

interface Tab { key: string; label: string; any?: string[]; staff?: boolean; }
const TABS: Tab[] = [
  { key: 'overview', label: 'Overview' }, { key: 'planning', label: 'Planning' }, { key: 'tasks', label: 'Tasks', any: ['tasks'] }, { key: 'team', label: 'Team', staff: true }, { key: 'materials', label: 'Materials', any: ['inventory', 'purchases'] }, { key: 'equipment', label: 'Equipment', any: ['equipment'] },
  { key: 'documents', label: 'Documents', any: ['documents', 'drawings'] }, { key: 'financials', label: 'Financials', any: ['budgets', 'invoices', 'expenses'] }, { key: 'reports', label: 'Reports', any: ['daily-reports', 'quality', 'safety'] }, { key: 'gallery', label: 'Gallery' },
];
const c = (key: string, label: string, type?: ColumnDef['type'], sub?: string): ColumnDef => ({ key, label, type, sub });

/** Home of one project: cover, key figures and a tab for each kind of work. Tabs follow the person's permissions. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<app-error *ngIf="error" [message]="error" (retry)="load()"></app-error><div class="stack" *ngIf="!p && !error"><div class="hero"></div><section class="card"><app-skeleton [rows]="7"></app-skeleton></section></div>
  <div class="stack" *ngIf="p">
    <header class="hero"><app-cover [project]="p" size="auto" [ratio]="null" [eager]="true"></app-cover><div class="shade"></div>
      <div class="acts no-print"><a *ngIf="p.canEdit" class="btn" routerLink="edit"><app-icon name="edit"></app-icon>Edit project</a><button *ngIf="p.canDelete" class="btn sq" [matMenuTriggerFor]="more" aria-label="More actions"><app-icon name="more_vert"></app-icon></button><mat-menu #more="matMenu"><button mat-menu-item (click)="remove()">Delete project</button></mat-menu></div>
      <div class="ttl"><p class="num">{{ p.code }} · {{ p.type | humanize }}</p><h1>{{ p.name }}</h1><p><app-icon name="place" [size]="17"></app-icon>{{ where }}</p></div></header>
    <dl class="card facts-bar"><div><dt>Status</dt><dd><app-status [value]="p.status"></app-status></dd></div><div class="wide"><dt>Progress</dt><dd><app-progress [value]="p.progress"></app-progress></dd></div><div *ngIf="p.manager"><dt>Project manager</dt><dd>{{ p.manager.name }}</dd></div><div><dt>{{ p.status === 'completed' ? 'Completed' : 'Expected finish' }}</dt><dd class="num">{{ (p.actualEndDate || p.endDate) | day }}</dd></div><div *ngIf="p.status !== 'completed' && p.status !== 'cancelled'"><dt>{{ daysLeft < 0 ? 'Past planned finish' : 'Time left' }}</dt><dd class="num" [class.tone-bad]="daysLeft < 0">{{ daysLeft < 0 ? -daysLeft : daysLeft }} days</dd></div><div *ngIf="p.contractValue"><dt>Contract value</dt><dd class="num">{{ p.contractValue | money: true }}</dd></div></dl>
    <nav class="tabs" role="tablist" aria-label="Project sections"><button *ngFor="let t of tabs" role="tab" [attr.aria-selected]="tab === t.key" [class.active]="tab === t.key" (click)="show(t.key)">{{ t.label }}</button></nav>

    <section class="card" *ngIf="waiting"><app-skeleton [rows]="7"></app-skeleton></section>
    <ng-container [ngSwitch]="waiting ? '' : tab">
      <div *ngSwitchCase="'overview'" class="split"><div class="stack">
        <app-panel title="About this project"><p class="about">{{ p.description || 'No description added yet.' }}</p><dl class="info"><div *ngIf="p.client"><dt>Client</dt><dd><a *ngIf="auth.can('clients:read'); else cl" [routerLink]="['/clients', p.client._id]">{{ p.client.name }}</a><ng-template #cl>{{ p.client.name }}</ng-template></dd></div><div><dt>Category</dt><dd>{{ p.type | humanize }}</dd></div><div *ngIf="p.builtUpArea"><dt>Built-up area</dt><dd class="num">{{ p.builtUpArea | number }} sq m</dd></div><div><dt>Start</dt><dd class="num">{{ p.startDate | day }}</dd></div><div><dt>Planned finish</dt><dd class="num">{{ p.endDate | day }}</dd></div><div *ngIf="p.priority"><dt>Priority</dt><dd>{{ p.priority | humanize }}</dd></div><div *ngIf="p.estimatedCost"><dt>Estimated cost</dt><dd class="num">{{ p.estimatedCost | money: true }}</dd></div><div *ngIf="p.latitude && p.longitude"><dt>Coordinates</dt><dd class="num">{{ p.latitude }}, {{ p.longitude }}</dd></div></dl></app-panel>
        <ng-container *ngTemplateOutlet="stages"></ng-container>
        <app-panel *ngIf="photos.length" title="Latest photos"><button actions class="btn quiet sm" (click)="show('gallery')">Open gallery</button><div class="strip"><button *ngFor="let x of photos.slice(0, 4)" (click)="view(x)"><app-photo [src]="'photos/' + x._id + '/thumb'" [alt]="x.caption || label(x.stage)" ratio="4 / 3"></app-photo><span class="truncate">{{ x.caption || label(x.stage) }}</span><small class="muted">{{ x.takenOn | day }}</small></button></div></app-panel>
        <app-project-costs *ngIf="auth.can('budgets:read')" [project]="id"></app-project-costs></div>
        <div class="stack"><app-panel *ngIf="people.length" title="Team" [padded]="false"><button actions class="btn quiet sm" (click)="show('team')">View team</button><ul class="list"><li *ngFor="let m of people.slice(0, 5)"><app-avatar [name]="m.name"></app-avatar><div class="grow"><p class="strong truncate">{{ m.name }}</p><p class="small muted truncate">{{ m.part }}</p></div></li></ul></app-panel>
          <app-panel *ngIf="!auth.isClient" title="Discussion"><app-comments *appWhenVisible resource="projects" [id]="id"></app-comments></app-panel><app-panel *ngIf="!auth.isClient" title="Files"><app-attachments *appWhenVisible resource="projects" [id]="id" [canAdd]="auth.can('projects:update')"></app-attachments></app-panel><app-panel *ngIf="!auth.isClient" title="Recent activity"><app-history *appWhenVisible resource="projects" [id]="id" [version]="p.updatedAt"></app-history></app-panel></div></div>

      <div *ngSwitchCase="'planning'" class="stack"><ng-container *ngTemplateOutlet="stages"></ng-container><app-project-plan *ngIf="auth.can('schedule:read')" [project]="id"></app-project-plan><app-project-records [project]="id" resource="sites" title="Sites" [columns]="cols.sites"></app-project-records></div>
      <div *ngSwitchCase="'tasks'" class="stack"><div class="row-flex"><a class="btn" routerLink="/tasks/board"><app-icon name="view_kanban"></app-icon>Task board</a></div><app-project-records [project]="id" resource="tasks" title="Tasks" [columns]="cols.tasks" [size]="25"></app-project-records><app-project-records [project]="id" resource="work-orders" title="Work orders" [columns]="cols.orders"></app-project-records></div>
      <div *ngSwitchCase="'team'" class="stack"><app-panel title="Project team"><div class="people"><article *ngFor="let m of people"><app-avatar [name]="m.name"></app-avatar><div><h3>{{ m.name }}</h3><p class="small muted">{{ m.part }}</p><a class="small" [href]="'mailto:' + m.email">{{ m.email }}</a></div></article></div></app-panel><app-project-records [project]="id" resource="labour" title="Labour on this project" [columns]="cols.labour" [size]="12"></app-project-records><app-project-records [project]="id" resource="employees" title="Employees assigned" [columns]="cols.employees"></app-project-records></div>
      <div *ngSwitchCase="'materials'" class="stack"><app-project-records [project]="id" resource="inventory" title="Stock on site" [columns]="cols.stock" [size]="15" [add]="false" empty="Stock appears here when purchase orders are received."></app-project-records><app-project-records [project]="id" resource="purchases" title="Purchase orders" [columns]="cols.purchases"></app-project-records></div>
      <app-project-records *ngSwitchCase="'equipment'" [project]="id" resource="equipment" title="Equipment on this project" [config]="equipment" [size]="24" empty="No equipment is assigned to this project."></app-project-records>
      <div *ngSwitchCase="'documents'" class="stack"><app-project-records [project]="id" resource="drawings" title="Drawings" [config]="drawings" [size]="12"></app-project-records><app-project-records [project]="id" resource="documents" title="Documents" [config]="documents" [size]="12"></app-project-records></div>
      <div *ngSwitchCase="'financials'" class="stack"><app-project-costs [project]="id"></app-project-costs><app-project-records [project]="id" resource="budgets" title="Budgets" [columns]="cols.budgets"></app-project-records><app-project-records [project]="id" resource="invoices" title="Invoices" [columns]="cols.invoices"></app-project-records><app-project-records [project]="id" resource="expenses" title="Expenses" [columns]="cols.expenses"></app-project-records></div>
      <div *ngSwitchCase="'reports'" class="stack"><app-project-records [project]="id" resource="daily-reports" title="Daily site reports" [columns]="cols.reports"></app-project-records><app-project-records [project]="id" resource="quality" title="Quality inspections" [columns]="cols.quality"></app-project-records><app-project-records [project]="id" resource="safety" title="Safety records" [columns]="cols.safety"></app-project-records></div>
      <app-gallery *ngSwitchCase="'gallery'" [project]="id" (changed)="reload()"></app-gallery></ng-container></div>
  <ng-template #stages><app-panel title="Construction stages"><ol *ngIf="p.milestones?.length; else noMs" class="stages"><li *ngFor="let m of p.milestones" [ngClass]="m.status"><span class="dot"><app-icon *ngIf="m.status === 'completed'" name="check" [size]="14"></app-icon></span><b>{{ m.title }}</b><small [class.tone-bad]="late(m)">{{ m.status === 'completed' ? 'Completed ' + ((m.completedOn || m.dueDate) | day) : (late(m) ? 'Overdue since ' : 'Due ') + (m.dueDate | day) }}</small></li></ol><ng-template #noMs><p class="muted">No milestones set.</p></ng-template></app-panel></ng-template>`,
  styles: [`.hero{position:relative;height:clamp(230px,36vh,370px);border-radius:6px;overflow:hidden;color:#fff;background:var(--navy)}.hero app-cover{position:absolute;inset:0}.shade{position:absolute;inset:0;background:linear-gradient(to top,rgba(8,20,34,.86),rgba(8,20,34,.3) 48%,rgba(8,20,34,0) 72%);pointer-events:none}.ttl{position:absolute;left:22px;right:22px;bottom:18px}.ttl h1{font-size:clamp(22px,3vw,32px);margin:2px 0 4px}.ttl p{display:flex;gap:5px;align-items:center}.acts{position:absolute;right:14px;top:14px;display:flex;gap:8px;z-index:1}.sq{padding:0 8px}
    .facts-bar{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:12px 22px;padding:13px 18px}.facts-bar .wide{min-width:0}@media(max-width:640px){.facts-bar{grid-template-columns:repeat(2,minmax(0,1fr))}.facts-bar app-progress{min-width:0}.info{grid-template-columns:repeat(2,minmax(0,1fr))}}dt{font-size:12px;color:var(--ink-3)}dd{margin-top:3px}.facts-bar dd{font-weight:600}.tabs{margin-bottom:0;background:var(--bg);position:sticky;top:56px;z-index:5}.split{display:grid;gap:var(--gap);grid-template-columns:minmax(0,1fr);align-items:start}@media(min-width:1180px){.split{grid-template-columns:minmax(0,1fr) 330px}}
    .about{max-width:76ch;margin-bottom:16px}.info{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:12px 20px}.strip{display:grid;gap:12px;grid-template-columns:repeat(auto-fill,minmax(min(170px,46%),1fr))}.strip button{border:0;background:none;padding:0;text-align:left;cursor:zoom-in;min-width:0;display:grid;gap:2px}.strip app-photo{border-radius:4px;margin-bottom:3px}
    .people{display:grid;gap:18px;grid-template-columns:repeat(auto-fill,minmax(min(240px,100%),1fr))}.people article{display:flex;gap:11px;min-width:0}.people app-avatar{width:44px;height:44px;font-size:14px;border-radius:4px}.people a{overflow-wrap:anywhere}
    .stages{display:grid;row-gap:16px;grid-template-columns:repeat(auto-fit,minmax(130px,1fr))}.stages li{position:relative;padding:28px 10px 0 0;display:grid;gap:2px;align-content:start}.stages li::before{content:'';position:absolute;top:9px;left:0;right:0;height:2px;background:var(--line-strong)}.stages li:last-child::before{right:calc(100% - 10px)}.stages .completed::before{background:var(--good)}.dot{position:absolute;top:0;left:0;width:20px;height:20px;border-radius:50%;background:var(--surface);border:2px solid var(--line-strong);display:grid;place-items:center;color:#fff}.completed .dot{background:var(--good);border-color:var(--good);color:var(--surface)}.in_progress .dot{border-color:var(--brand);box-shadow:inset 0 0 0 4px var(--surface),inset 0 0 0 10px var(--brand)}.stages small{color:var(--ink-3)}.stages small.tone-bad{color:var(--bad)}`],
})
export class ProjectDetailPage implements OnInit, OnDestroy {
  /** The project; right after a click on a list this is the row from that list, until `full`. */
  p: Rec = null; full = false; id = ''; error = ''; tab = 'overview'; photos: ProjectPhoto[] = []; people: { name: string; email: string; part: string }[] = []; daysLeft = 0; readonly label = stageLabel; readonly drawings = DRAWINGS; readonly documents = DOCUMENTS; readonly equipment = EQUIPMENT;
  readonly tabs = TABS.filter((t) => (!t.any || t.any.some((r) => this.auth.can(`${r}:read`))) && !(t.staff && this.auth.isClient));
  readonly cols = {
    sites: [c('name', 'Site', 'text', 'code'), c('supervisor', 'Supervisor', 'ref'), c('permitNumber', 'Permit'), c('permitExpiry', 'Permit expires', 'date'), statusColumn], tasks: [c('title', 'Task', 'text', 'code'), c('assignee', 'Assignee', 'ref'), c('priority', 'Priority', 'status'), statusColumn, c('dueDate', 'Due', 'date')], orders: [c('title', 'Work order', 'text', 'code'), c('contractor', 'Contractor', 'ref'), c('endDate', 'Finish', 'date'), statusColumn, c('total', 'Value', 'money')],
    labour: [c('name', 'Worker', 'text', 'code'), c('trade', 'Trade', 'enum'), c('skillLevel', 'Skill', 'enum'), c('contractor', 'Contractor', 'ref'), statusColumn], employees: [c('name', 'Employee', 'text', 'code'), c('designation', 'Designation'), c('department', 'Department', 'enum'), c('phone', 'Phone')], stock: [c('material', 'Material', 'ref'), c('site', 'Site', 'ref'), c('quantity', 'Quantity', 'number'), c('material.unit', 'Unit', 'enum'), c('value', 'Value', 'money')],
    purchases: [c('code', 'Order'), c('supplier', 'Supplier', 'ref'), c('expectedDate', 'Expected', 'date'), statusColumn, c('total', 'Total', 'money')], budgets: [c('name', 'Budget', 'text', 'code'), statusColumn, c('total', 'Total', 'money')], invoices: [codeColumn, c('type', 'Type', 'enum'), c('dueDate', 'Due', 'date'), statusColumn, c('total', 'Total', 'money'), c('balance', 'Balance', 'money')], expenses: [c('title', 'Expense', 'text', 'code'), c('category', 'Category', 'enum'), c('date', 'Date', 'date'), statusColumn, c('total', 'Total', 'money')],
    reports: [c('date', 'Date', 'date', 'code'), c('workSummary', 'Work done'), c('progress', 'Progress', 'progress'), c('labourCount', 'Labour', 'number'), statusColumn], quality: [c('title', 'Inspection', 'text', 'code'), c('type', 'Type', 'enum'), c('scheduledDate', 'Scheduled', 'date'), c('score', 'Score %', 'number'), statusColumn], safety: [c('title', 'Record', 'text', 'code'), c('type', 'Type', 'enum'), c('severity', 'Severity', 'status'), c('occurredAt', 'Occurred', 'date'), statusColumn],
  };
  private readonly destroy$ = new Subject<void>(); private readonly another$ = new Subject<void>(); private photosOf = '';
  constructor(private route: ActivatedRoute, private router: Router, private api: ApiService, public auth: AuthService, private photoApi: PhotoService, private dialog: MatDialog, private dialogs: DialogService, private toast: ToastService, private crumbs: BreadcrumbService, private socket: SocketService, private el: ElementRef<HTMLElement>, private cdr: ChangeDetectorRef) {}
  /** These tabs show the project itself; the others load their own records and need not wait for it. */
  get waiting(): boolean { return !this.full && ['overview', 'planning', 'team'].includes(this.tab); }
  get where(): string { return [this.p.address, this.p.city, this.p.state].filter(Boolean).join(', ') || 'No location set'; }
  late = (m: Rec): boolean => m.status !== 'completed' && m.dueDate.slice(0, 10) < new Date().toISOString().slice(0, 10);

  ngOnInit(): void {
    this.route.queryParamMap.pipe(takeUntil(this.destroy$)).subscribe((q) => { const t = q.get('tab') ?? 'overview'; this.tab = this.tabs.some((x) => x.key === t) ? t : 'overview'; if (this.id) this.loadPhotos(); this.cdr.markForCheck(); });
    this.route.paramMap.pipe(takeUntil(this.destroy$)).subscribe((m) => { this.id = m.get('id')!; this.another$.next(); this.full = false; this.p = null; this.photos = []; const row = this.api.known('projects', this.id); if (row) this.take(row); this.load(); });
    merge(this.socket.changesOf('projects').pipe(filter((e) => e.id === this.id && !['deleted', 'comment'].includes(e.action))), this.socket.changesOf('photos').pipe(filter((e) => e.project === this.id))).pipe(debounceTime(400), takeUntil(this.destroy$)).subscribe(() => this.reload());
  }
  ngOnDestroy(): void { this.destroy$.next(); this.destroy$.complete(); }
  show(tab: string): void { void this.router.navigate([], { relativeTo: this.route, queryParams: { tab: tab === 'overview' ? null : tab }, replaceUrl: true }).then(() => {
    // Someone who scrolled down starts the new section at its beginning, with the heading out of the way.
    const bar = this.el.nativeElement.querySelector('.tabs'); const above = bar?.previousElementSibling?.getBoundingClientRect().bottom ?? 0; const top = parseFloat(bar ? getComputedStyle(bar).top : '0');
    if (above < top) window.scrollBy(0, above - top);
  }); }
  /** After a change to the project or its photos. */
  reload(): void { this.photosOf = ''; this.load(); }
  load(): void {
    this.error = '';
    this.api.watch(`projects/${this.id}`).pipe(takeUntil(merge(this.another$, this.destroy$))).subscribe({ next: (p) => { this.full = true; this.take(p); }, error: (e: ApiError) => { this.error = e.message; if (e.status === 403 || e.status === 404) this.p = null; this.cdr.markForCheck(); } });
    this.loadPhotos();
  }
  private loadPhotos(): void {
    if (this.tab !== 'overview' || this.photosOf === this.id) return;
    this.photosOf = this.id;
    this.photoApi.watch({ project: this.id, pageSize: 8 }).pipe(takeUntil(merge(this.another$, this.destroy$))).subscribe({ next: (r) => { this.photos = r.items; this.cdr.markForCheck(); }, error: () => (this.photosOf = '') });
  }
  private take(p: Rec): void {
    this.p = p; this.crumbs.setLeaf(p.name); this.daysLeft = Math.ceil((new Date(p.endDate).getTime() - Date.now()) / 86_400_000);
    this.people = [...(p.manager ? [{ ...p.manager, part: 'Project manager' }] : []), ...(p.team ?? []).filter((m: Rec) => m._id !== p.manager?._id).map((m: Rec) => ({ ...m, part: m.jobTitle ?? 'Team member' }))]; this.cdr.markForCheck();
  }
  view(x: ProjectPhoto): void { openLightbox(this.dialog, this.photos, x); }
  remove(): void { this.dialogs.confirm('Delete project?', `${this.p.code} will be removed from every list.`, 'Delete', true).subscribe((ok) => ok && this.api.delete(`projects/${this.id}`).subscribe(() => { this.toast.success('Project deleted'); void this.router.navigate(['/projects']); })); }
}
