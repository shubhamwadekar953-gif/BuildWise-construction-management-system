import type { Actor } from '../interfaces';
import { Company, Material, Project, Site, StockItem, StockMovement } from '../models';
import { conflict, invalid, notFound } from '../utils/errors';
import { idOf, round2, utcDay } from '../utils/helpers';
import { usersWithPermission } from './access.service';
import { notify } from './notification.service';
import { nextCode } from './resource.service';

const round3 = (n: number) => Math.round(n * 1000) / 1000;

async function stockAt(actor: Actor, material: unknown, site: any) {
  return (
    (await StockItem.findOne({ company: actor.companyId, material, site: site._id, isDeleted: false } as any)) ??
    new StockItem({ company: actor.companyId, material, site: site._id, project: site.project, quantity: 0, avgRate: 0, createdBy: actor.userId })
  );
}

/** Applies a quantity change using weighted-average costing. */
async function apply(stock: any, delta: number, rate: number): Promise<void> {
  const next = round3(stock.quantity + delta);
  if (next < 0) throw conflict(`Not enough stock: only ${stock.quantity} available at this site`);
  if (delta > 0) stock.avgRate = next > 0 ? round2((stock.quantity * stock.avgRate + delta * rate) / next) : rate;
  stock.quantity = next;
  stock.value = round2(next * stock.avgRate);
  await stock.save();
}

/** Mutates balances for a ledger entry. Must run inside a transaction. */
export async function applyMovement(m: any, actor: Actor): Promise<void> {
  if (m.type !== 'adjustment' && m.quantity < 0) throw invalid([{ field: 'quantity', message: 'Quantity must be positive' }]);
  const material = await Material.findOne({ _id: m.material, company: actor.companyId, isDeleted: false } as any);
  const site = await Site.findOne({ _id: m.site, company: actor.companyId, isDeleted: false } as any);
  if (!material || !site) throw notFound('Material or site not found');
  m.project = site.project;
  const stock = await stockAt(actor, material._id, site);
  const cost = stock.avgRate || material.standardRate || 0;
  switch (m.type) {
    case 'receipt': m.rate = m.rate || material.standardRate || 0; await apply(stock, m.quantity, m.rate); break;
    case 'return': m.rate = cost; await apply(stock, m.quantity, cost); break;
    case 'adjustment': m.rate = cost; await apply(stock, m.quantity, cost); break;
    case 'consumption': m.rate = cost; await apply(stock, -m.quantity, cost); break;
    case 'transfer': {
      const to = m.toSite ? await Site.findOne({ _id: m.toSite, company: actor.companyId, isDeleted: false } as any) : null;
      if (!to) throw invalid([{ field: 'toSite', message: 'Select the destination site' }]);
      if (idOf(to) === idOf(site)) throw invalid([{ field: 'toSite', message: 'Choose a different site' }]);
      m.rate = cost;
      await apply(stock, -m.quantity, cost);
      await apply(await stockAt(actor, material._id, to), m.quantity, cost);
      break;
    }
  }
  if (m.type !== 'transfer') m.toSite = undefined;
  m.value = round2(m.quantity * m.rate);
  m.balanceAfter = stock.quantity;
  await alertIfLow(actor.companyId, material, site, stock.quantity);
}

export async function alertIfLow(companyId: string, material: any, site: any, quantity: number): Promise<void> {
  if (!material.reorderLevel || quantity > material.reorderLevel) return;
  const company: any = await Company.findById(companyId).select('settings').lean();
  if (company?.settings?.lowStockAlerts === false) return;
  const users = await usersWithPermission(companyId, 'purchases:create', site.project);
  await notify({
    companyId, userIds: users, kind: 'alert', link: `/inventory?material=${idOf(material)}`,
    title: `Low stock: ${material.name} at ${site.name}`,
    body: `${quantity} ${material.unit} left, reorder level is ${material.reorderLevel}.${material.reorderQty ? ` Suggested order: ${material.reorderQty} ${material.unit}.` : ''}`,
    dedupeKey: `low:${idOf(material)}:${idOf(site)}:${utcDay().toISOString().slice(0, 10)}`,
  });
}

/** Records delivered quantities against a purchase order and posts them to stock. */
export async function receiveOrder(po: any, actor: Actor, lines: { itemId: string; quantity: number }[], reference?: string): Promise<void> {
  if (!['ordered', 'partially_received'].includes(po.status)) throw conflict('Only orders placed with the supplier can be received');
  if (!(await Project.exists({ _id: po.project, company: actor.companyId } as any))) throw notFound('Project not found');
  for (const line of lines) {
    const item = po.items.id(line.itemId);
    if (!item) throw invalid([{ field: 'items', message: 'Order line not found' }]);
    const open = round3(item.quantity - item.receivedQty);
    if (line.quantity > open) throw invalid([{ field: 'items', message: `Only ${open} ${item.unit ?? ''} outstanding on "${item.description ?? 'item'}"` }]);
    const m = new StockMovement({
      company: actor.companyId, type: 'receipt', material: item.material, site: po.site, quantity: line.quantity, rate: item.rate,
      purchaseOrder: po._id, reference: reference || po.code, createdBy: actor.userId, updatedBy: actor.userId,
    });
    await applyMovement(m, actor);
    m.code = await nextCode(actor.companyId, 'STM');
    await m.save();
    item.receivedQty = round3(item.receivedQty + line.quantity);
  }
  const complete = po.items.every((i: any) => i.receivedQty >= i.quantity);
  po.status = complete ? 'received' : 'partially_received';
  if (complete) po.receivedDate = new Date();
}
