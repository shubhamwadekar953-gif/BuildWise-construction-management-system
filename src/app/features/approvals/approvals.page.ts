import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { ApiError, Rec, TransitionInfo } from '../../core/models';
import { ApiService } from '../../core/services/api.service';
import { ToastService } from '../../core/services/ui.services';
import { DialogService } from '../../shared/components/dialogs';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="stack"><app-page-header title="Approvals" description="Everything waiting for your decision, oldest first. Your own submissions go to someone else."></app-page-header>
    <div *ngIf="items?.length" class="spread bar"><div class="kinds" role="group" aria-label="Kind of request"><button *ngFor="let k of kinds" class="btn sm" [class.on]="kind === k.type" [attr.aria-pressed]="kind === k.type" (click)="kind = k.type">{{ k.type || 'All' }} <b class="num">{{ k.count }}</b></button></div><p class="small"><span class="muted">Value waiting</span>&ngsp;<b class="num">{{ value | money }}</b></p></div>
    <section class="card"><app-skeleton *ngIf="!items && !error"></app-skeleton><app-error *ngIf="error" [message]="error" (retry)="load()"></app-error><app-empty *ngIf="items && !items.length" icon="fact_check" title="Nothing is waiting for you"></app-empty>
      <div class="table-wrap" *ngIf="items?.length"><table class="table stackable"><thead><tr><th>Request</th><th>Project</th><th>Submitted</th><th class="right">Amount</th><th><span class="sr-only">Decision</span></th></tr></thead><tbody><tr *ngFor="let i of shown"><td><a [routerLink]="['/', i.resource, i.id]" class="strong">{{ i.label }}</a><div class="small muted">{{ i.type }}</div></td><td data-label="Project">{{ i.project || '–' }}</td><td data-label="Submitted"><div>{{ i.submittedBy }}<div class="small muted"><span [class.tone-bad]="late(i)">{{ i.submittedAt | ago }}</span></div></div></td><td class="right" data-label="Amount" [class.nil]="i.amount === null">{{ i.amount === null ? '–' : (i.amount | money) }}</td><td><div class="act"><button *ngFor="let t of i.transitions" class="btn sm" [class.danger]="t.name === 'reject'" [class.primary]="t.name !== 'reject'" [disabled]="busy === i.id" (click)="run(i, t)">{{ short(t) }}</button></div></td></tr></tbody></table></div></section></div>`,
  styles: ['.bar{flex-wrap:wrap;gap:10px}.kinds{display:flex;flex-wrap:wrap;gap:6px}.kinds .on{border-color:var(--brand);background:var(--brand-soft);color:var(--brand)}.act{display:flex;gap:8px;justify-content:flex-end}@media(max-width:640px){.act{justify-content:stretch;margin-top:8px}.act .btn{flex:1;min-height:40px}}'],
})
export class ApprovalsPage implements OnInit {
  items: Rec[] | null = null; busy = ''; error = ''; kind = ''; kinds: { type: string; count: number }[] = [];
  constructor(private api: ApiService, private dialogs: DialogService, private toast: ToastService, private cdr: ChangeDetectorRef) {}
  ngOnInit(): void { this.load(); }
  get shown(): Rec[] { return (this.items ?? []).filter((i) => !this.kind || i.type === this.kind); }
  get value(): number { return this.shown.reduce((a, i) => a + (i.amount ?? 0), 0); }
  /** Requests should not wait longer than three days. */
  late = (i: Rec): boolean => Date.now() - new Date(i.submittedAt).getTime() > 3 * 86_400_000;
  private count(): void { const by = new Map<string, number>(); this.items!.forEach((i) => by.set(i.type, (by.get(i.type) ?? 0) + 1)); this.kinds = [{ type: '', count: this.items!.length }, ...Array.from(by, ([type, count]) => ({ type, count }))]; if (!by.has(this.kind)) this.kind = ''; }
  short = (t: TransitionInfo): string => (t.name === 'approve' ? 'Approve' : t.label);
  load(): void { this.error = ''; this.api.watch<Rec[]>('approvals').subscribe({ next: (r) => { this.items = r.map((i) => ({ ...i, transitions: i.transitions.filter((t: TransitionInfo) => t.name !== 'cancel') })); this.count(); this.busy = ''; this.cdr.markForCheck(); }, error: (e: ApiError) => { this.error = e.message; this.cdr.markForCheck(); } }); }
  run(i: Rec, t: TransitionInfo): void {
    this.dialogs.ask({ title: `${this.short(t)}?`, message: i.label, confirm: this.short(t), danger: t.name === 'reject', note: t.noteRequired ? 'required' : 'optional' }).subscribe((r) => {
      if (!r) return;
      this.busy = i.id;
      this.api.transition(i.resource, i.id, t.name, r).subscribe({ next: () => { this.toast.success(`${i.label}: decision saved`); this.load(); }, error: () => this.load() });
    });
  }
}
