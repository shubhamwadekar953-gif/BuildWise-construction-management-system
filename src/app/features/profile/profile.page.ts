import { Component } from '@angular/core';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { finalize } from 'rxjs/operators';
import { ApiError } from '../../core/models';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/ui.services';
import { applyServerErrors, errorText, matches, phoneNumber, strongPassword } from '../../shared/validators/validators';

const text = (v = '', ...validators: any[]) => new FormControl(v, { nonNullable: true, validators });
@Component({
  template: `<div class="stack"><app-page-header title="My profile" [description]="(auth.user?.email || '') + ' · ' + (auth.user?.role?.name || '')"></app-page-header>
    <div class="two"><app-panel title="Personal details"><form [formGroup]="profile" (ngSubmit)="saveProfile()"><div class="field"><label for="n">Full name</label><input id="n" class="control" formControlName="name"></div><div class="field"><label for="j">Job title</label><input id="j" class="control" formControlName="jobTitle"></div><div class="field"><label for="p">Phone</label><input id="p" class="control" formControlName="phone"><span *ngIf="profile.controls.phone.invalid" class="error">{{ err(profile, 'phone') }}</span></div><label class="check"><input type="checkbox" formControlName="emailNotifications">Send me notifications by e-mail</label><button class="btn primary" [disabled]="profile.invalid || profile.pristine || busy">Save details</button></form></app-panel>
    <app-panel title="Change password"><form [formGroup]="password" (ngSubmit)="savePassword()"><p class="muted">You will be signed out on all other devices.</p><div class="field"><label for="c">Current password</label><input id="c" type="password" class="control" formControlName="currentPassword" autocomplete="current-password"><span *ngIf="bad('currentPassword')" class="error">{{ err(password, 'currentPassword') }}</span></div><div class="field"><label for="np">New password</label><input id="np" type="password" class="control" formControlName="newPassword" autocomplete="new-password"><span *ngIf="bad('newPassword')" class="error">{{ err(password, 'newPassword') }}</span></div><div class="field"><label for="rp">Repeat new password</label><input id="rp" type="password" class="control" formControlName="repeat" autocomplete="new-password"><span *ngIf="bad('repeat')" class="error">{{ err(password, 'repeat') }}</span></div><button class="btn primary" [disabled]="busy">Change password</button></form></app-panel></div>`,
  styles: ['.two{display:grid;gap:var(--gap);align-items:start;grid-template-columns:repeat(auto-fit,minmax(min(340px,100%),1fr));max-width:1100px}form{display:grid;gap:16px;justify-items:start}.field{width:100%}'],
})
export class ProfilePage {
  busy = false; private readonly u = this.auth.user!;
  profile = new FormGroup({ name: text(this.u.name, Validators.required), jobTitle: text(this.u.jobTitle), phone: text(this.u.phone, phoneNumber), emailNotifications: new FormControl(this.u.emailNotifications, { nonNullable: true }) });
  password = new FormGroup({ currentPassword: text('', Validators.required), newPassword: text('', Validators.required, strongPassword), repeat: text('', Validators.required, matches('newPassword')) });
  constructor(public auth: AuthService, private toast: ToastService) {}
  err = (g: FormGroup, k: string): string => errorText(g.get(k));
  bad(k: string): boolean { const c = this.password.get(k)!; return c.invalid && c.touched; }
  saveProfile(): void { const v = this.profile.getRawValue(); this.busy = true; this.auth.updateProfile({ ...v, phone: v.phone || undefined }).pipe(finalize(() => (this.busy = false))).subscribe({ next: () => { this.profile.markAsPristine(); this.toast.success('Details saved'); }, error: (e: ApiError) => applyServerErrors(this.profile, e.errors) }); }
  savePassword(): void {
    this.password.controls.repeat.updateValueAndValidity();
    if (this.password.invalid) { this.password.markAllAsTouched(); return; }
    const { currentPassword, newPassword } = this.password.getRawValue(); this.busy = true;
    this.auth.changePassword(currentPassword, newPassword).pipe(finalize(() => (this.busy = false))).subscribe({ next: () => { this.password.reset(); this.toast.success('Password changed'); }, error: (e: ApiError) => applyServerErrors(this.password, e.errors) });
  }
}
