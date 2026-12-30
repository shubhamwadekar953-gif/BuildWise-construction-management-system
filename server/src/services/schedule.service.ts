import type { Actor } from '../interfaces';
import { ScheduleActivity } from '../models';
import { invalid } from '../utils/errors';
import { DAY, daysBetween, idOf, utcDay } from '../utils/helpers';

export interface CpmInput { id: string; start: Date; end: Date; dependencies: string[] }
export interface CpmResult { slackDays: number; critical: boolean }

/** Backward pass over the dependency graph using planned dates: slack = days an activity can slip before the finish moves. */
export function criticalPath(items: CpmInput[]): Map<string, CpmResult> {
  const byId = new Map(items.map((i) => [i.id, i]));
  const successors = new Map<string, CpmInput[]>();
  for (const i of items) for (const d of i.dependencies) if (byId.has(d)) successors.set(d, [...(successors.get(d) ?? []), i]);
  const finish = Math.max(0, ...items.map((i) => utcDay(i.end).getTime()));
  const latest = new Map<string, number>();
  const visiting = new Set<string>();
  const latestFinish = (i: CpmInput): number => {
    const known = latest.get(i.id);
    if (known !== undefined) return known;
    if (visiting.has(i.id)) return finish; // cycles are rejected on save; guard against bad legacy data
    visiting.add(i.id);
    let lf = finish;
    for (const s of successors.get(i.id) ?? []) lf = Math.min(lf, latestFinish(s) - daysBetween(s.start, s.end) * DAY - DAY);
    visiting.delete(i.id);
    latest.set(i.id, lf);
    return lf;
  };
  return new Map(items.map((i) => {
    const slackDays = Math.round((latestFinish(i) - utcDay(i.end).getTime()) / DAY);
    return [i.id, { slackDays, critical: slackDays <= 0 }];
  }));
}

/** Finish-to-start rules: no cycles, and an activity starts after everything it depends on. */
export async function validateDependencies(doc: any, actor: Actor): Promise<void> {
  if (!doc.dependencies?.length) return;
  const all: any[] = await ScheduleActivity.find({ company: actor.companyId, project: doc.project, isDeleted: false } as any).select('name startDate endDate dependencies').lean();
  const graph = new Map(all.map((a) => [idOf(a), a.dependencies.map(idOf) as string[]]));
  graph.set(idOf(doc), doc.dependencies.map(idOf));
  const seen = new Set<string>();
  const reaches = (from: string): boolean => {
    if (from === idOf(doc)) return true;
    if (seen.has(from)) return false;
    seen.add(from);
    return (graph.get(from) ?? []).some(reaches);
  };
  if (graph.get(idOf(doc))!.some(reaches)) throw invalid([{ field: 'dependencies', message: 'This would create a circular dependency' }]);
  for (const a of all) {
    if (graph.get(idOf(doc))!.includes(idOf(a)) && doc.startDate && utcDay(doc.startDate) < utcDay(a.endDate)) {
      throw invalid([{ field: 'startDate', message: `Must start after "${a.name}" finishes (${a.endDate.toISOString().slice(0, 10)})` }]);
    }
  }
}
