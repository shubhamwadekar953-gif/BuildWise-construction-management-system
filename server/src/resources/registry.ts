import type { ResourceDefinition } from '../interfaces/resource';
import { notFound } from '../utils/errors';
import { complianceResources } from './compliance.resources';
import { financeResources } from './finance.resources';
import { peopleResources } from './people.resources';
import { projectResources } from './project.resources';
import { supplyResources } from './supply.resources';

export const resources: ResourceDefinition[] = [];
const byKey = new Map<string, ResourceDefinition>();

/** Called once at start-up; keeps module initialisation order irrelevant. */
export function registerResources(): void {
  if (resources.length) return;
  resources.push(...projectResources, ...peopleResources, ...supplyResources, ...financeResources, ...complianceResources);
  for (const r of resources) byKey.set(r.key, r);
}
export function resourceByKey(key: string): ResourceDefinition {
  const def = byKey.get(key);
  if (!def) throw notFound('Unknown resource');
  return def;
}
