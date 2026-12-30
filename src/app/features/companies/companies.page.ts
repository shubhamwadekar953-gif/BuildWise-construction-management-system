import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { FormGroup } from '@angular/forms';
import { finalize } from 'rxjs/operators';
import { ApiError, Rec } from '../../core/models';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/ui.services';
import { buildGroup } from '../../shared/components/form.components';
import { DialogService } from '../../shared/components/dialogs';
import { FieldSection } from '../../shared/resource-config';
import { applyServerErrors } from '../../shared/validators/validators';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="stack"><app-page-header title="Companies" description="Each company’s data is fully separated from the others."><button class="btn primary" *ngIf="!form" (click)="start()"><app-icon name="add"></app-icon>Add company</button></app-page-header>
    <form *ngIf="form" class="card" [formGroup]="form" (ngSubmit)="save()" novalidate><div class="card-body"><app-dynamic-form [group]="form" [sections]="sections"></app-dynamic-form></div><footer><button type="button" class="btn" (click)="form = null">Cancel</button><button class="btn primary" [disabled]="busy">Create company</button></footer></form>
    <section class="card"><app-skeleton *ngIf="!rows"></app-skeleton><div class="table-wrap" *ngIf="rows"><table class="table"><thead><tr><th>Company</th><th>City</th><th class="right">Users</th><th>Status</th><th><span class="sr-only">Actions</span></th></tr></thead><tbody><tr *ngFor="let c of rows"><td class="strong">{{ c.name }}<div class="small muted">{{ c.email }}</div></td><td>{{ c.city || '–' }}</td><td class="right">{{ c.users }}</td><td><app-status [value]="c.status"></app-status></td><td><div class="act"><span *ngIf="c._id === current" class="muted">Working here</span><button *ngIf="c._id !== current" class="btn sm" (click)="auth.switchCompany(c._id)">Open workspace</button><button *ngIf="c._id !== auth.user!.homeCompanyId" class="btn sm" [class.danger]="c.status === 'active'" (click)="setStatus(c)">{{ c.status === 'active' ? 'Suspend' : 'Activate' }}</button></div></td></tr></tbody></table></div></section></div>`,
  styles: ['footer{display:flex;gap:10px;justify-content:flex-end;padding:14px 20px;border-top:1px solid var(--line)}.act{display:flex;gap:8px;justify-content:flex-end;align-items:center}'],
})
export class CompaniesPage implements OnInit {
  rows: Rec[] | null = null; form: FormGroup | null = null; busy = false; readonly current = this.auth.user?.company._id;
  readonly sections: FieldSection[] = [{ title: 'Company', fields: [{ key: 'name', label: 'Company name', required: true }, { key: 'currency', label: 'Currency', type: 'select', options: ['INR', 'USD', 'EUR', 'GBP', 'AED'], default: 'INR', required: true }] }, { title: 'First administrator', fields: [{ key: 'adminName', label: 'Full name', required: true }, { key: 'adminEmail', label: 'E-mail', type: 'email', required: true }, { key: 'adminPassword', label: 'Initial password', type: 'password', required: true, hint: 'At least 10 characters with upper case, lower case and a number' }] }];
  constructor(private api: ApiService, public auth: AuthService, private toast: ToastService, private dialogs: DialogService, private cdr: ChangeDetectorRef) {}
  ngOnInit(): void { this.load(); }
  private load(): void { this.api.get<Rec[]>('companies').subscribe((r) => { this.rows = r; this.cdr.markForCheck(); }); }
  start(): void { this.form = buildGroup(this.sections.flatMap((s) => s.fields), null); }
  save(): void { const f = this.form!; if (f.invalid) { f.markAllAsTouched(); return; } this.busy = true; this.api.post('companies', f.getRawValue()).pipe(finalize(() => { this.busy = false; this.cdr.markForCheck(); })).subscribe({ next: () => { this.toast.success('Company created'); this.form = null; this.load(); }, error: (e: ApiError) => { applyServerErrors(f, e.errors); } }); }
  setStatus(c: Rec): void { const suspend = c.status === 'active'; this.dialogs.confirm(suspend ? 'Suspend company?' : 'Activate company?', suspend ? `Nobody at ${c.name} will be able to sign in until you activate it again.` : `${c.name} can sign in again.`, suspend ? 'Suspend' : 'Activate', suspend).subscribe((ok) => ok && this.api.patch(`companies/${c._id}/status`, { status: suspend ? 'suspended' : 'active' }).subscribe(() => this.load())); }
}
