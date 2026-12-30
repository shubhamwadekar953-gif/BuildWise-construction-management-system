import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Inject, OnDestroy, OnInit } from '@angular/core';
import { Subject } from 'rxjs';
import { finalize, takeUntil } from 'rxjs/operators';
import { ApiError, Rec } from '../../core/models';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/ui.services';
import { RECORD_CONTEXT, RecordContext } from '../../shared/resource-config';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<app-panel *ngIf="show" title="Deliveries" [padded]="false"><div class="table-wrap"><table class="table"><thead><tr><th>Material</th><th class="right">Ordered</th><th class="right">Received</th><th *ngIf="open">Receive now</th></tr></thead><tbody><tr *ngFor="let l of lines"><td>{{ l.name }}</td><td class="right">{{ l.quantity }} {{ l.unit }}</td><td class="right">{{ l.receivedQty }}</td><td *ngIf="open"><input *ngIf="l.left > 0; else full" type="number" class="control num qty" min="0" [max]="l.left" step="any" [(ngModel)]="l.now" [attr.aria-label]="'Quantity received of ' + l.name"><ng-template #full><app-status value="received"></app-status></ng-template></td></tr></tbody></table></div>
    <footer *ngIf="open"><input class="control" placeholder="Delivery note number" [(ngModel)]="reference" maxlength="120" aria-label="Delivery note number"><button class="btn" (click)="fill()">Receive everything</button><button class="btn primary" [disabled]="busy || !any" (click)="save()">{{ busy ? 'Saving…' : 'Add to stock' }}</button></footer></app-panel>`,
  styles: ['.qty{width:120px;min-height:32px}footer{display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap;padding:14px 20px;border-top:1px solid var(--line)}footer .control{width:220px;margin-right:auto}'],
})
export class ReceiveGoodsComponent implements OnInit, OnDestroy {
  show = false; open = false; busy = false; lines: Rec[] = []; reference = ''; private id = ''; private readonly destroy$ = new Subject<void>();
  constructor(@Inject(RECORD_CONTEXT) private ctx: RecordContext, private api: ApiService, private auth: AuthService, private toast: ToastService, private cdr: ChangeDetectorRef) {}
  ngOnInit(): void {
    this.ctx.record$.pipe(takeUntil(this.destroy$)).subscribe((r) => {
      this.id = r._id; this.show = ['ordered', 'partially_received', 'received'].includes(r.status); this.open = ['ordered', 'partially_received'].includes(r.status) && this.auth.can('purchases:update') && this.auth.can('inventory:create');
      this.lines = r.items.map((i: Rec) => ({ id: i._id, name: i.material?.name ?? i.description, unit: i.unit, quantity: i.quantity, receivedQty: i.receivedQty, left: Math.round((i.quantity - i.receivedQty) * 1000) / 1000, now: null })); this.cdr.markForCheck();
    });
  }
  ngOnDestroy(): void { this.destroy$.next(); this.destroy$.complete(); }
  get any(): boolean { return this.lines.some((l) => +l.now > 0); }
  fill(): void { for (const l of this.lines) l.now = l.left || null; }
  save(): void {
    this.busy = true;
    this.api.post(`purchases/${this.id}/receive`, { items: this.lines.filter((l) => +l.now > 0).map((l) => ({ itemId: l.id, quantity: +l.now })), reference: this.reference || undefined }).pipe(finalize(() => { this.busy = false; this.cdr.markForCheck(); }))
      .subscribe({ next: () => { this.toast.success('Delivery added to stock'); this.reference = ''; this.ctx.reload(); }, error: (e: ApiError) => e.status === 422 && this.toast.error(e.errors[0]?.message ?? e.message) });
  }
}
