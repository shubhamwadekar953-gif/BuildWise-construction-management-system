import { Component, OnInit } from '@angular/core';
import { FormGroup } from '@angular/forms';
import { finalize } from 'rxjs/operators';
import { ApiError, Rec } from '../../core/models';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/ui.services';
import { buildGroup } from '../../shared/components/form.components';
import { addressFields, FieldSection } from '../../shared/resource-config';
import { applyServerErrors } from '../../shared/validators/validators';

@Component({
  template: `<div class="stack narrow"><app-page-header title="Company settings"></app-page-header><section class="card" *ngIf="!profile"><app-skeleton></app-skeleton></section>
    <form *ngIf="profile && rules" class="card" (ngSubmit)="save()" novalidate><div class="card-body stack"><p *ngFor="let p of problems" class="tone-bad" role="alert">{{ p }}</p><app-dynamic-form [group]="profile" [sections]="profileSections"></app-dynamic-form><hr><app-dynamic-form [group]="rules" [sections]="ruleSections"></app-dynamic-form></div><footer *appCan="'settings:update'"><button class="btn primary" [disabled]="busy">{{ busy ? 'Saving…' : 'Save settings' }}</button></footer></form></div>`,
  styles: ['.narrow{max-width:980px}hr{border:0;border-top:1px solid var(--line);margin:0;width:100%}footer{display:flex;justify-content:flex-end;padding:14px 20px;border-top:1px solid var(--line)}'],
})
export class SettingsPage implements OnInit {
  profile: FormGroup | null = null; rules: FormGroup | null = null; busy = false; problems: string[] = [];
  readonly profileSections: FieldSection[] = [{ title: 'Company profile', fields: [{ key: 'name', label: 'Company name', required: true }, { key: 'legalName', label: 'Legal name', hint: 'Printed on invoices and orders' }, { key: 'registrationNo', label: 'Registration number' }, { key: 'taxId', label: 'Tax ID / GSTIN' }, { key: 'email', label: 'E-mail', type: 'email' }, { key: 'phone', label: 'Phone', type: 'phone' }, { key: 'website', label: 'Website' }, { key: 'currency', label: 'Currency', type: 'select', options: ['INR', 'USD', 'EUR', 'GBP', 'AED'], required: true, hint: 'Existing amounts are not converted' }, ...addressFields] }];
  readonly ruleSections: FieldSection[] = [{ title: 'Finance rules', fields: [{ key: 'defaultTaxRate', label: 'Default tax %', type: 'percent' }, { key: 'invoiceTermsDays', label: 'Invoice terms (days)', type: 'number', max: 365 }, { key: 'expenseAutoApproveBelow', label: 'Approve expenses automatically below', type: 'money', hint: '0 means every expense needs approval' }] }, { title: 'Operations and alerts', fields: [{ key: 'geofenceRadiusM', label: 'Default check-in radius (m)', type: 'number', min: 20, max: 10000 }, { key: 'reminderLeadDays', label: 'Send reminders this many days ahead', type: 'number', max: 60 }, { key: 'lowStockAlerts', label: 'Alert when stock reaches the reorder level', type: 'bool' }, { key: 'emailNotifications', label: 'Send notifications by e-mail too', type: 'bool' }] }];
  constructor(private api: ApiService, private auth: AuthService, private toast: ToastService) {}
  ngOnInit(): void { this.api.get('company').subscribe((c) => this.fill(c)); }
  private fill(c: Rec): void { this.profile = buildGroup(this.profileSections[0]!.fields, c); this.rules = buildGroup(this.ruleSections.flatMap((s) => s.fields), c.settings ?? {}); if (!this.auth.can('settings:update')) { this.profile.disable(); this.rules.disable(); } }
  save(): void {
    if (this.profile!.invalid || this.rules!.invalid) { this.profile!.markAllAsTouched(); this.rules!.markAllAsTouched(); return; }
    this.busy = true; this.problems = [];
    this.api.patch('company', { ...this.profile!.getRawValue(), settings: this.rules!.getRawValue() }).pipe(finalize(() => (this.busy = false))).subscribe({ next: (c) => { this.fill(c); this.toast.success('Settings saved'); this.auth.loadUser().subscribe(); }, error: (e: ApiError) => (this.problems = applyServerErrors(this.profile!, e.errors)) });
  }
}
