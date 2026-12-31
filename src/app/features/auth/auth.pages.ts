import { Component } from '@angular/core';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { finalize } from 'rxjs/operators';
import { ApiError } from '../../core/models';
import { AuthService } from '../../core/services/auth.service';
import { errorText, matches, strongPassword } from '../../shared/validators/validators';

@Component({
  template: `<div class="side"><img loading="lazy" src="assets/photos/login.webp" alt="Apartment buildings under construction with tower cranes"><div class="shade"></div><div class="say"><p class="big">Projects, sites, materials, people and money in one place.</p><p class="cr">Photo: <a href="https://commons.wikimedia.org/wiki/File:Apartment_building_construction_site_Vuosaari_1.jpg" target="_blank" rel="noopener noreferrer">kallerna, Wikimedia Commons</a>, <a href="https://creativecommons.org/licenses/by-sa/4.0" target="_blank" rel="noopener noreferrer">CC BY-SA 4.0</a>, cropped</p></div></div>
    <main><div class="box"><p class="brand"><img src="assets/logo.svg" alt="" width="34" height="34">BuildWise</p><router-outlet></router-outlet></div></main>`,
  styles: [`:host{display:grid;min-height:100vh;grid-template-columns:minmax(0,1fr)}.side{display:none}@media(min-width:900px){:host{grid-template-columns:minmax(0,1.35fr) minmax(400px,1fr)}.side{display:block;background:#0f2742;color:#fff;position:relative;overflow:hidden}.side img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}.shade{position:absolute;inset:0;background:linear-gradient(to top,rgba(8,20,34,.88),rgba(8,20,34,0) 48%)}.say{position:absolute;left:36px;right:36px;bottom:28px}.big{font-size:25px;line-height:1.3;font-weight:600;max-width:22em;text-wrap:balance;margin-bottom:14px}.cr{font-size:12px;color:#c6d2e0}.cr a{color:inherit;text-decoration:underline}}main{display:grid;place-items:center;padding:32px 24px;background:var(--surface)}.box{width:100%;max-width:360px}.brand{display:flex;align-items:center;gap:11px;font-weight:600;font-size:19px;margin-bottom:32px}`],
})
export class AuthShellComponent {}

const FORM_CSS = ['form{display:grid;gap:16px;margin-top:22px}.alert{background:var(--bad-soft);color:var(--bad);padding:10px 12px;border-radius:var(--radius)}.btn{width:100%;min-height:42px}.pw{position:relative}.pw .icon-btn{position:absolute;right:2px;top:1px}'];

@Component({
  template: `<h1>Sign in</h1><p class="muted">Use the account your company administrator created for you.</p>
  <form [formGroup]="form" (ngSubmit)="submit()" novalidate><p *ngIf="error" class="alert" role="alert">{{ error }}</p>
    <div class="field"><label for="email">E-mail</label><input id="email" type="email" class="control" formControlName="email" autocomplete="username" [class.invalid]="bad('email')" appAutofocus><span *ngIf="bad('email')" class="error">{{ text('email', 'E-mail') }}</span></div>
    <div class="field"><span class="spread"><label for="password" class="label">Password</label><a routerLink="/auth/forgot-password" class="small">Forgot password?</a></span><div class="pw"><input id="password" [type]="show ? 'text' : 'password'" class="control" formControlName="password" autocomplete="current-password" [class.invalid]="bad('password')"><button type="button" class="icon-btn" (click)="show = !show" [attr.aria-label]="show ? 'Hide password' : 'Show password'"><app-icon [name]="show ? 'visibility_off' : 'visibility'"></app-icon></button></div><span *ngIf="bad('password')" class="error">{{ text('password', 'Password') }}</span></div>
    <button class="btn primary" [disabled]="busy">{{ busy ? 'Signing in…' : 'Sign in' }}</button></form>`,
  styles: FORM_CSS,
})
export class LoginPage {
  form = new FormGroup({ email: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.email] }), password: new FormControl('', { nonNullable: true, validators: [Validators.required] }) });
  busy = false; error = ''; show = false;
  constructor(private auth: AuthService, private router: Router, private route: ActivatedRoute) {}
  bad(k: 'email' | 'password'): boolean { const c = this.form.controls[k]; return c.invalid && c.touched; }
  text = (k: string, l: string): string => errorText(this.form.get(k), l);
  submit(): void {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    const { email, password } = this.form.getRawValue();
    this.busy = true; this.error = '';
    this.auth.login(email.trim(), password).pipe(finalize(() => (this.busy = false))).subscribe({
      next: () => { const url = this.route.snapshot.queryParamMap.get('returnUrl'); void this.router.navigateByUrl(url?.startsWith('/') && !url.startsWith('//') ? url : '/dashboard'); }, error: (e: ApiError) => (this.error = e.message),
    });
  }
}

@Component({
  template: `<h1>Reset your password</h1><ng-container *ngIf="!sent; else done"><p class="muted">Enter your e-mail and we will send you a link that works for 30 minutes.</p>
    <form [formGroup]="form" (ngSubmit)="submit()" novalidate><p *ngIf="error" class="alert" role="alert">{{ error }}</p><div class="field"><label for="email">E-mail</label><input id="email" type="email" class="control" formControlName="email" autocomplete="username" appAutofocus></div><button class="btn primary" [disabled]="busy || form.invalid">Send reset link</button></form></ng-container>
    <ng-template #done><p role="status">If an account exists for {{ form.value.email }}, a reset link is on its way.</p></ng-template><p style="margin-top:20px"><a routerLink="/auth/login">Back to sign in</a></p>`,
  styles: FORM_CSS,
})
export class ForgotPasswordPage {
  form = new FormGroup({ email: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.email] }) }); busy = false; sent = false; error = '';
  constructor(private auth: AuthService) {}
  submit(): void { if (this.form.invalid) return; this.busy = true; this.auth.forgotPassword(this.form.getRawValue().email).pipe(finalize(() => (this.busy = false))).subscribe({ next: () => (this.sent = true), error: (e: ApiError) => (this.error = e.message) }); }
}

@Component({
  template: `<h1>Choose a new password</h1><p *ngIf="!token" class="muted">This link is incomplete. Open it again from the e-mail, or <a routerLink="/auth/forgot-password">request a new one</a>.</p>
    <form *ngIf="token" [formGroup]="form" (ngSubmit)="submit()" novalidate><p *ngIf="error" class="alert" role="alert">{{ error }}</p>
      <div class="field"><label for="p1">New password</label><input id="p1" type="password" class="control" formControlName="password" autocomplete="new-password"><span *ngIf="form.controls.password.touched && form.controls.password.invalid; else h" class="error">{{ text('password') }}</span><ng-template #h><span class="hint">At least 10 characters with upper case, lower case and a number</span></ng-template></div>
      <div class="field"><label for="p2">Repeat password</label><input id="p2" type="password" class="control" formControlName="repeat" autocomplete="new-password"><span *ngIf="form.controls.repeat.touched && form.controls.repeat.invalid" class="error">{{ text('repeat') }}</span></div><button class="btn primary" [disabled]="busy">Save password</button></form>`,
  styles: FORM_CSS,
})
export class ResetPasswordPage {
  readonly token = window.location.hash.slice(1); busy = false; error = '';
  form = new FormGroup({ password: new FormControl('', { nonNullable: true, validators: [Validators.required, strongPassword] }), repeat: new FormControl('', { nonNullable: true, validators: [Validators.required, matches('password')] }) });
  constructor(private auth: AuthService, private router: Router) { history.replaceState(null, '', window.location.pathname); }
  text = (k: string): string => errorText(this.form.get(k), 'Password');
  submit(): void {
    this.form.controls.repeat.updateValueAndValidity();
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    this.busy = true;
    this.auth.resetPassword(this.token, this.form.getRawValue().password).pipe(finalize(() => (this.busy = false))).subscribe({ next: () => void this.router.navigate(['/auth/login']), error: (e: ApiError) => (this.error = e.errors[0]?.message ?? e.message) });
  }
}
