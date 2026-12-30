import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { forkJoin } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { ApiError, Rec } from '../../core/models';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/ui.services';
import { DialogService } from '../../shared/components/dialogs';

const ACTIONS = ['read', 'create', 'update', 'delete', 'approve'];
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="stack"><app-page-header title="Roles and permissions" description="A role decides what people can do and which records they see."><button *appCan="'roles:create'" class="btn primary" (click)="create()"><app-icon name="add"></app-icon>New role</button></app-page-header>
    <div class="cols"><nav class="card" aria-label="Roles"><button *ngFor="let r of roles" (click)="select(r)" [class.on]="r._id === draft?._id"><b>{{ r.name }}</b><small class="muted">{{ r.users }} user{{ r.users === 1 ? '' : 's' }}</small></button></nav>
      <form *ngIf="draft as d" class="card" (ngSubmit)="save()"><div class="card-body stack"><p *ngIf="admin" class="note">This role always has full access inside the company and cannot be changed.</p><p *ngIf="error" class="tone-bad" role="alert">{{ error }}</p>
        <div class="heads"><div class="field"><label for="rn">Role name</label><input id="rn" name="name" class="control" [(ngModel)]="d.name" [disabled]="locked" maxlength="80"></div><div class="field"><label for="rs">Records they see</label><select id="rs" name="scope" class="control" [(ngModel)]="d.scope" [disabled]="locked"><option value="all">Everything in the company</option><option value="assigned">Only projects they are assigned to</option><option value="client">Only their own client records</option></select></div><div class="field"><label for="rd">Dashboard</label><select id="rd" name="dash" class="control" [(ngModel)]="d.dashboard" [disabled]="locked"><option *ngFor="let k of dashboards" [value]="k">{{ k | humanize }}</option></select></div></div><div class="field"><label for="de">Description</label><input id="de" name="desc" class="control" [(ngModel)]="d.description" [disabled]="locked" maxlength="500"></div></div>
        <div class="table-wrap" *ngIf="!admin"><table class="table matrix"><thead><tr><th>Area</th><th *ngFor="let a of actions">{{ a | humanize }}</th></tr></thead><tbody *ngFor="let g of groups"><tr class="grp"><th [attr.colspan]="6">{{ g.group }}</th></tr><tr *ngFor="let s of g.subjects"><td>{{ s.label }}</td><td *ngFor="let a of actions"><input *ngIf="s.actions.includes(a)" type="checkbox" [checked]="granted.has(s.key + ':' + a)" [disabled]="locked || !auth.can(s.key + ':' + a)" (change)="toggle(s, a)" [attr.aria-label]="s.label + ': ' + a"></td></tr></tbody></table></div>
        <footer *ngIf="!locked"><button *ngIf="d._id && !d.isSystem && auth.can('roles:delete')" type="button" class="btn danger" (click)="remove()">Delete role</button><span class="grow"></span><button class="btn primary" [disabled]="busy || !d.name?.trim()">{{ busy ? 'Saving…' : d._id ? 'Save role' : 'Create role' }}</button></footer></form></div></div>`,
  styles: ['.cols{display:grid;gap:20px;grid-template-columns:minmax(0,1fr);align-items:start}@media(min-width:1000px){.cols{grid-template-columns:230px minmax(0,1fr)}}nav{overflow:hidden}nav button{display:grid;width:100%;text-align:left;border:0;border-bottom:1px solid var(--line);background:none;padding:10px 16px;cursor:pointer}nav button:hover{background:var(--hover)}nav .on{background:var(--brand-soft)}nav b{font-weight:500}.heads{display:grid;gap:16px;grid-template-columns:repeat(auto-fit,minmax(200px,1fr))}.matrix td:not(:first-child),.matrix thead th:not(:first-child){text-align:center;width:88px}.matrix input{width:17px;height:17px;accent-color:var(--brand)}.grp th{color:var(--ink);font-weight:600}footer{display:flex;gap:10px;padding:14px 20px;border-top:1px solid var(--line);position:sticky;bottom:var(--tabbar);background:var(--surface);border-radius:0 0 8px 8px}.grow{flex:1}.note{background:var(--info-soft);padding:10px 14px;border-radius:var(--radius)}'],
})
export class RolesPage implements OnInit {
  roles: Rec[] = []; groups: Rec[] = []; draft: Rec = null; granted = new Set<string>(); busy = false; error = ''; readonly actions = ACTIONS; readonly dashboards = ['admin', 'project_manager', 'site_engineer', 'accountant', 'client'];
  constructor(private api: ApiService, public auth: AuthService, private toast: ToastService, private dialogs: DialogService, private cdr: ChangeDetectorRef) {}
  get admin(): boolean { return !!this.draft?.permissions?.includes('*'); }
  get locked(): boolean { return this.admin || !this.auth.can(this.draft?._id ? 'roles:update' : 'roles:create'); }
  ngOnInit(): void { this.load(); }
  private load(id?: string): void { forkJoin([this.api.get<Rec[]>('roles'), this.api.get<Rec[]>('roles/permissions')]).subscribe(([r, g]) => { this.roles = r; this.groups = g; this.select(r.find((x) => x._id === id) ?? r.find((x) => !x.permissions.includes('*')) ?? r[0]); this.cdr.markForCheck(); }); }
  select(r: Rec): void { this.error = ''; this.draft = { ...r }; this.granted = new Set(this.groups.flatMap((g) => g.subjects.flatMap((s: Rec) => s.actions.filter((a: string) => r.permissions.includes(`${s.key}:${a}`) || r.permissions.includes(`${s.key}:*`)).map((a: string) => `${s.key}:${a}`)))); }
  create(): void { this.draft = { name: '', scope: 'assigned', dashboard: 'project_manager', permissions: [] }; this.granted = new Set(); this.error = ''; }
  /** Every other action needs read access to be usable. */
  toggle(s: Rec, a: string): void { const k = `${s.key}:${a}`; if (this.granted.has(k)) { this.granted.delete(k); if (a === 'read') for (const x of s.actions) this.granted.delete(`${s.key}:${x}`); } else { this.granted.add(k); this.granted.add(`${s.key}:read`); } }
  save(): void {
    const { _id, name, description, scope, dashboard } = this.draft; const body = { name, description: description || undefined, scope, dashboard, permissions: [...this.granted] };
    this.busy = true; this.error = '';
    (_id ? this.api.put(`roles/${_id}`, body) : this.api.post('roles', body)).pipe(finalize(() => { this.busy = false; this.cdr.markForCheck(); })).subscribe({ next: (r) => { this.toast.success('Role saved'); this.load(r._id); }, error: (e: ApiError) => (this.error = e.errors[0]?.message ?? e.message) });
  }
  remove(): void { this.dialogs.confirm('Delete role?', `"${this.draft.name}" will no longer be available.`, 'Delete role', true).subscribe((ok) => ok && this.api.delete(`roles/${this.draft._id}`).subscribe(() => this.load())); }
}
