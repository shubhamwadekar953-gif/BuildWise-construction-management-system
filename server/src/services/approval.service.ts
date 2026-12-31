import type { Actor } from '../interfaces';
import { resources } from '../resources/registry';
import { can, subjectOf } from './access.service';
import { labelOf, listInStates, transitionsFor } from './resource.service';

const PENDING = ['pending_approval', 'submitted', 'under_review'];

/** Everything the caller may decide on, oldest first. */
export async function approvalQueue(actor: Actor) {
  const groups = await Promise.all(resources
    .filter((d) => d.transitions?.some((t) => t.permission === 'approve' && t.from.some((f) => PENDING.includes(f))) && can(actor, `${subjectOf(d)}:approve`))
    .map(async (def) => {
      const states = [...new Set(def.transitions!.filter((t) => t.permission === 'approve').flatMap((t) => t.from).filter((f) => PENDING.includes(f)))];
      const items = await listInStates(def, actor, states, 50);
      return items.map((i) => ({ ...i, availableTransitions: transitionsFor(def, actor, i) })).filter((i) => i.availableTransitions.length).map((i) => ({
        resource: def.key, type: def.label, id: i._id, label: labelOf(def, i), project: i.project?.name, amount: def.sumField ? i[def.sumField] : null, status: i.status,
        submittedAt: i.workflowLog?.at(-1)?.at ?? i.updatedAt, submittedBy: i.workflowLog?.at(-1)?.byName, transitions: i.availableTransitions,
      }));
    }));
  return groups.flat().sort((a, b) => new Date(a.submittedAt).getTime() - new Date(b.submittedAt).getTime());
}
