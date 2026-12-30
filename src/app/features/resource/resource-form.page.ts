import { Component, HostListener, OnInit } from '@angular/core';
import { FormGroup } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Observable } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { HasUnsavedChanges } from '../../core/guards/guards';
import { ApiError, Rec } from '../../core/models';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { BreadcrumbService, ToastService } from '../../core/services/ui.services';
import { buildGroup, serialise } from '../../shared/components/form.components';
import { DialogService } from '../../shared/components/dialogs';
import { refLabel } from '../../shared/pipes/pipes';
import { FieldSection, ResourceConfig } from '../../shared/resource-config';
import { applyServerErrors } from '../../shared/validators/validators';

/** Create and edit form generated from a resource configuration. */
@Component({
  template: `
  <div class="stack wrap">
    <app-page-header [title]="(id ? 'Edit ' : 'New ') + config.singular.toLowerCase()" [description]="heading"></app-page-header>
    <app-error *ngIf="loadError" [message]="loadError" (retry)="load()"></app-error>
    <section class="card" *ngIf="!group && !loadError"><app-skeleton [rows]="8"></app-skeleton></section>
    <form *ngIf="group" class="card" [formGroup]="group" (ngSubmit)="save()" novalidate>
      <div class="card-body"><div *ngIf="problems.length" class="alert" role="alert"><p *ngFor="let p of problems">{{ p }}</p></div><app-dynamic-form [group]="group" [sections]="sections" [value]="record"></app-dynamic-form></div>
      <footer><button type="button" class="btn" (click)="leave()">Cancel</button><button class="btn primary" [disabled]="saving">{{ saving ? 'Saving…' : id ? 'Save changes' : 'Create ' + config.singular.toLowerCase() }}</button></footer>
    </form>
  </div>`,
  styles: ['.wrap{max-width:1120px}footer{display:flex;justify-content:flex-end;gap:10px;padding:14px 20px;border-top:1px solid var(--line);position:sticky;bottom:var(--tabbar);background:var(--surface);border-radius:0 0 8px 8px;z-index:2}.alert{background:var(--bad-soft);color:var(--bad);padding:10px 14px;border-radius:var(--radius);margin-bottom:18px}'],
})
export class ResourceFormPage implements OnInit, HasUnsavedChanges {
  readonly config: ResourceConfig = this.route.snapshot.data['config'];
  readonly id: string | null = this.route.snapshot.paramMap.get('id');
  group: FormGroup | null = null; record: Rec = null; sections: FieldSection[] = []; saving = false; saved = false; problems: string[] = []; loadError = ''; heading = '';
  constructor(private route: ActivatedRoute, private router: Router, private api: ApiService, private auth: AuthService, private toast: ToastService, private dialogs: DialogService, private crumbs: BreadcrumbService) {}

  ngOnInit(): void { this.load(); }
  load(): void {
    this.loadError = '';
    if (!this.id) { this.build(null); return; }
    this.api.get(`${this.config.key}/${this.id}`).subscribe({
      next: (r) => { if (!r.canEdit) { void this.router.navigate(['..'], { relativeTo: this.route, replaceUrl: true }); return; } this.crumbs.setLeaf(`Edit ${r.code ?? refLabel(r)}`); this.heading = [r.code, refLabel(r[this.config.titleKey]) || r[this.config.titleKey]].filter(Boolean).join(' · '); this.build(r); },
      error: (e: ApiError) => (this.loadError = e.message),
    });
  }
  private build(r: Rec): void {
    this.sections = this.config.sections.map((s) => ({ ...s, fields: s.fields.filter((f) => !(f.createOnly && this.id) && this.auth.can(f.permission)) })).filter((s) => s.fields.length);
    this.record = r;
    const g = buildGroup(this.sections.flatMap((s) => s.fields), r);
    // Links such as /tasks/new?project=... prefill the form.
    if (!this.id) for (const [k, v] of Object.entries(this.route.snapshot.queryParams)) g.get(k)?.setValue(v);
    this.group = g;
  }

  save(): void {
    if (!this.group || this.saving) return;
    this.problems = [];
    if (this.group.invalid) {
      this.group.markAllAsTouched();
      setTimeout(() => (document.querySelector('.control.invalid') as HTMLElement | null)?.focus());
      return;
    }
    const raw = this.group.getRawValue();
    const fields = this.sections.flatMap((s) => s.fields);
    const body = serialise(fields.map((f) => f), raw);
    for (const f of fields) if (f.showIf && !f.showIf(raw)) body[f.key] = f.type === 'lines' ? [] : null;
    this.saving = true;
    const call$ = this.id ? this.api.patch(`${this.config.key}/${this.id}`, { ...body, _updatedAt: this.record.updatedAt }) : this.api.post(this.config.key, body);
    call$.pipe(finalize(() => (this.saving = false))).subscribe({
      next: (r) => { this.saved = true; this.toast.success(this.id ? 'Changes saved' : `${this.config.singular} created`); void this.router.navigate(this.id ? ['..'] : ['..', r._id], { relativeTo: this.route, replaceUrl: true }); },
      error: (e: ApiError) => { if (e.status === 422) { this.problems = applyServerErrors(this.group!, e.errors); if (!e.errors.length) this.problems = [e.message]; } },
    });
  }
  leave(): void { void this.router.navigate(['..'], { relativeTo: this.route }); }
  canLeave(): boolean | Observable<boolean> { return this.saved || !this.group?.dirty || this.dialogs.confirm('Discard changes?', 'What you entered on this form has not been saved.', 'Discard changes', true); }
  @HostListener('window:beforeunload', ['$event']) warn(e: BeforeUnloadEvent): void { if (!this.saved && this.group?.dirty) { e.preventDefault(); e.returnValue = ''; } }
}
