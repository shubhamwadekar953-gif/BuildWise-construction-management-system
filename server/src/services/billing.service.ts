import type { Actor } from '../interfaces';
import { Invoice } from '../models';
import { conflict, invalid, notFound } from '../utils/errors';
import { round2 } from '../utils/helpers';

async function invoiceFor(payment: any, actor: Actor) {
  const invoice = await Invoice.findOne({ _id: payment.invoice, company: actor.companyId, isDeleted: false } as any);
  if (!invoice) throw notFound('Invoice not found');
  return invoice;
}

async function settle(invoice: any, delta: number): Promise<void> {
  invoice.paidAmount = Math.max(0, round2(invoice.paidAmount + delta));
  invoice.status = invoice.paidAmount <= 0 ? 'issued' : invoice.paidAmount >= invoice.total ? 'paid' : 'partially_paid';
  await invoice.save();
}

export async function applyPayment(payment: any, actor: Actor): Promise<void> {
  const invoice = await invoiceFor(payment, actor);
  if (!['issued', 'partially_paid'].includes(invoice.status)) throw conflict('Payments can only be recorded on issued invoices with an open balance');
  if (!(payment.amount > 0)) throw invalid([{ field: 'amount', message: 'Amount must be greater than zero' }]);
  if (payment.amount > invoice.balance) throw invalid([{ field: 'amount', message: `Amount exceeds the open balance of ${invoice.balance}` }]);
  Object.assign(payment, {
    direction: invoice.type === 'receivable' ? 'received' : 'paid',
    project: invoice.project, client: invoice.client, supplier: invoice.supplier, contractor: invoice.contractor,
  });
  await settle(invoice, payment.amount);
}

export async function reversePayment(payment: any, actor: Actor): Promise<void> {
  await settle(await invoiceFor(payment, actor), -payment.amount);
}
