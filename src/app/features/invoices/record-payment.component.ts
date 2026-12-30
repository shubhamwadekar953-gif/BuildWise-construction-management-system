import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Inject, OnDestroy, OnInit } from '@angular/core';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import { Rec } from '../../core/models';
import { AuthService } from '../../core/services/auth.service';
import { RECORD_CONTEXT, RecordContext } from '../../shared/resource-config';

/** Balance summary with a prefilled link to the payment form. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<section *ngIf="invoice as i" class="card card-body bar"><div class="g"><p><span class="strong num">{{ i.paidAmount | money }}</span>&ngsp;<span class="muted">paid of {{ i.total | money }}</span></p><app-progress [value]="i.total ? (i.paidAmount / i.total) * 100 : 0" label="Paid"></app-progress></div><a *ngIf="can" class="btn primary" routerLink="/payments/new" [queryParams]="{ invoice: i._id, amount: i.balance }">Record payment</a></section>`,
  styles: ['.bar{display:flex;gap:24px;align-items:center;flex-wrap:wrap}.g{flex:1;min-width:220px;display:grid;gap:6px}'],
})
export class RecordPaymentComponent implements OnInit, OnDestroy {
  invoice: Rec = null; can = false; private readonly destroy$ = new Subject<void>();
  constructor(@Inject(RECORD_CONTEXT) private ctx: RecordContext, private auth: AuthService, private cdr: ChangeDetectorRef) {}
  ngOnInit(): void { this.ctx.record$.pipe(takeUntil(this.destroy$)).subscribe((r) => { this.invoice = ['draft', 'cancelled'].includes(r.status) ? null : r; this.can = r.balance > 0 && this.auth.can('payments:create'); this.cdr.markForCheck(); }); }
  ngOnDestroy(): void { this.destroy$.next(); this.destroy$.complete(); }
}
