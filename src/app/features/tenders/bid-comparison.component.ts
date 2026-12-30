import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Inject, OnDestroy, OnInit } from '@angular/core';
import { of, Subject } from 'rxjs';
import { map, switchMap, takeUntil } from 'rxjs/operators';
import { Rec } from '../../core/models';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { RECORD_CONTEXT, RecordContext } from '../../shared/resource-config';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<app-panel *ngIf="tender && can" title="Bid comparison" [padded]="false"><a actions *ngIf="tender.status === 'published'" class="btn sm" routerLink="/quotations/new" [queryParams]="{ tender: tender._id, project: tender.project?._id, vendorType: tender.vendorType }">Add quotation</a>
    <p *ngIf="!bids.length" class="card-body muted">No quotations received yet.</p><div class="table-wrap" *ngIf="bids.length"><table class="table"><thead><tr><th>Bidder</th><th>Status</th><th class="right">Days</th><th class="right">Total</th><th class="right">Against estimate</th></tr></thead><tbody><tr *ngFor="let b of bids; let first = first"><td><a [routerLink]="['/quotations', b._id]">{{ (b.contractor || b.supplier) | refLabel }}</a>&ngsp;<span *ngIf="first && bids.length > 1" class="small muted">lowest</span></td><td><app-status [value]="b.status"></app-status></td><td class="right">{{ b.deliveryDays ?? '–' }}</td><td class="right">{{ b.total | money }}</td><td class="right" [class.tone-bad]="diff(b) > 0">{{ tender.estimatedValue ? (diff(b) > 0 ? '+' : '') + diff(b) + '%' : '–' }}</td></tr></tbody></table></div></app-panel>`,
})
export class BidComparisonComponent implements OnInit, OnDestroy {
  tender: Rec = null; bids: Rec[] = []; readonly can = this.auth.can('quotations:read'); private readonly destroy$ = new Subject<void>();
  constructor(@Inject(RECORD_CONTEXT) private ctx: RecordContext, private api: ApiService, private auth: AuthService, private cdr: ChangeDetectorRef) {}
  ngOnInit(): void { this.ctx.record$.pipe(switchMap((t) => (this.can ? this.api.list('quotations', { tender: t._id, sort: 'total', pageSize: 50 }).pipe(map((p) => ({ t, bids: p.items.filter((b) => b.status !== 'draft') }))) : of({ t, bids: [] }))), takeUntil(this.destroy$)).subscribe(({ t, bids }) => { this.tender = t; this.bids = bids; this.cdr.markForCheck(); }); }
  ngOnDestroy(): void { this.destroy$.next(); this.destroy$.complete(); }
  /** Estimates exclude tax, so bids are compared before tax. */
  diff = (b: Rec): number => Math.round(((b.subtotal - this.tender.estimatedValue) / this.tender.estimatedValue) * 1000) / 10;
}
