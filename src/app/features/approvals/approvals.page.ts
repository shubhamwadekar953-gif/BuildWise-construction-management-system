import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { ApiError, Rec, TransitionInfo } from '../../core/models';
import { ApiService } from '../../core/services/api.service';
import { ToastService } from '../../core/services/ui.services';
import { DialogService } from '../../shared/components/dialogs';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="stack"><app-page-header title="Approvals" description="Everything waiting for your decision, oldest first. Your own submissions go to someone else."></app-page-header>
    <section class="card"><app-skeleton *ngIf="!items && !error"></app-skeleton><app-error *ngIf="error" [message]="error" (retry)="load()"></app-error><app-empty *ngIf="items && !items.length" icon="fact_check" title="Nothing is waiting for you"></app-empty>
      <div class="table-wrap" *ngIf="items?.length"><table class="table"><thead><tr><th>Request</th><th>Project</th><th>Submitted</th><th class="right">Amount</th><th><span class="sr-only">Decision</span></th></tr></thead><tbody><tr *ngFor="let i of items"><td><a [routerLink]="['/', i.resource, i.id]" class="strong">{{ i.label }}</a><div class="small muted">{{ i.type }}</div></td><td>{{ i.project || '–' }}</td><td>{{ i.submittedBy }}<div class="small muted">{{ i.submittedAt | ago }}</div></td><td class="right">{{ i.amount === null ? '–' : (i.amount | money) }}</td><td><div class="act"><button *ngFor="let t of i.transitions" class="btn sm" [class.danger]="t.name === 'reject'" [class.primary]="t.name !== 'reject'" [disabled]="busy === i.id" (click)="run(i, t)">{{ short(t) }}</button></div></td></tr></tbody></table></div></section></div>`,
  styles: ['.act{display:flex;gap:8px;justify-content:flex-end}'],
})
export class ApprovalsPage implements OnInit {
  items: Rec[] | null = null; busy = ''; error = '';
  constructor(private api: ApiService, private dialogs: DialogService, private toast: ToastService, private cdr: ChangeDetectorRef) {}
  ngOnInit(): void { this.load(); }
  short = (t: TransitionInfo): string => (t.name === 'approve' ? 'Approve' : t.label);
  load(): void { this.error = ''; this.api.get<Rec[]>('approvals').subscribe({ next: (r) => { this.items = r.map((i) => ({ ...i, transitions: i.transitions.filter((t: TransitionInfo) => t.name !== 'cancel') })); this.busy = ''; this.cdr.markForCheck(); }, error: (e: ApiError) => { this.error = e.message; this.cdr.markForCheck(); } }); }
  run(i: Rec, t: TransitionInfo): void {
    this.dialogs.ask({ title: `${this.short(t)}?`, message: i.label, confirm: this.short(t), danger: t.name === 'reject', note: t.noteRequired ? 'required' : 'optional' }).subscribe((r) => {
      if (!r) return;
      this.busy = i.id;
      this.api.transition(i.resource, i.id, t.name, r).subscribe({ next: () => { this.toast.success(`${i.label}: decision saved`); this.load(); }, error: () => this.load() });
    });
  }
}
