import type { Actor } from '../interfaces';
import { PurchaseOrder, Quotation, Site, Tender, WorkOrder } from '../models';
import { conflict } from '../utils/errors';
import { addDays, idOf } from '../utils/helpers';
import { nextCode } from './resource.service';

const lines = (q: any) => q.items.map((i: any) => ({ material: i.material, description: i.description, quantity: i.quantity, unit: i.unit, rate: i.rate, taxRate: i.taxRate }));

/** Accepting a quotation awards its tender, rejects the competing bids and drafts the resulting order. */
export async function acceptQuotation(q: any, actor: Actor): Promise<void> {
  if (q.tender) {
    const tender = await Tender.findOne({ _id: q.tender, company: actor.companyId } as any);
    if (!tender || !['published', 'evaluation'].includes(tender.status)) throw conflict('The tender is not open for award');
    tender.status = 'awarded';
    tender.awardedQuotation = q._id;
    tender.workflowLog.push({ action: 'award', from: 'evaluation', to: 'awarded', by: actor.userId, byName: actor.name, at: new Date(), note: `Awarded to ${q.code}` });
    await tender.save();
    await Quotation.updateMany({ tender: q.tender, company: actor.companyId, _id: { $ne: q._id }, status: { $in: ['draft', 'submitted'] } } as any, { status: 'rejected' });
  }
  const base = { company: actor.companyId, project: q.project, quotation: q._id, items: lines(q), createdBy: actor.userId, updatedBy: actor.userId };
  const start = new Date();
  const end = addDays(start, q.deliveryDays || 30);
  if (q.vendorType === 'contractor') {
    await WorkOrder.create({ ...base, code: await nextCode(actor.companyId, 'WO'), title: q.title, contractor: q.contractor, startDate: start, endDate: end } as any);
    return;
  }
  // A purchase order needs stock materials and a delivery site; otherwise the buyer raises it by hand.
  const site = await Site.findOne({ company: actor.companyId, project: q.project, isDeleted: false, status: 'active' } as any).select('_id');
  if (site && q.items.every((i: any) => i.material)) {
    await PurchaseOrder.create({ ...base, code: await nextCode(actor.companyId, 'PO'), supplier: q.supplier, site: idOf(site), expectedDate: end } as any);
  }
}
