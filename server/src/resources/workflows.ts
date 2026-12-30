import type { Transition } from '../interfaces/resource';

export const approvalFlow: Transition[] = [
  { name: 'submit', label: 'Submit for approval', from: ['draft', 'rejected'], to: 'pending_approval', permission: 'update', requestsApproval: true },
  { name: 'approve', label: 'Approve', from: ['pending_approval'], to: 'approved', permission: 'approve', separationOfDuties: true },
  { name: 'reject', label: 'Reject', from: ['pending_approval'], to: 'rejected', permission: 'approve', noteRequired: true, separationOfDuties: true },
];
export const EDITABLE = ['draft', 'rejected'];

export const ticketFlow: Transition[] = [
  { name: 'start', label: 'Start work', from: ['open'], to: 'in_progress', permission: 'update' },
  { name: 'resolve', label: 'Resolve', from: ['open', 'in_progress'], to: 'resolved', permission: 'update', noteRequired: true },
  { name: 'close', label: 'Close', from: ['resolved'], to: 'closed', permission: 'create' },
  { name: 'reopen', label: 'Reopen', from: ['resolved', 'closed'], to: 'open', permission: 'create', noteRequired: true },
];
