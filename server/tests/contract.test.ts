/** Keeps the Angular screen configuration in step with the API: every field, column and filter must exist here. */
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { registerResources, resources } from '../src/resources/registry';

const features = path.resolve(__dirname, '../../src/app/features');
const skip = existsSync(features) ? false : 'web application not checked out';

test('screen configuration matches the API models', { skip }, async () => {
  registerResources();
  const problems: string[] = [];
  const configs: any[] = [];
  for (const dir of readdirSync(features)) {
    const file = path.join(features, dir, `${dir}.config.ts`);
    if (existsSync(file)) configs.push(...Object.values(await import(`file://${file.replace(/\\/g, '/')}`)).filter((v: any) => v?.key && v?.sections));
  }
  assert.ok(configs.length >= 34, `only ${configs.length} configurations found`);
  const at = (schema: any, key: string): any => { const [head, ...rest] = key.split('.'); const p = schema.path(key) ?? schema.path(head) ?? (schema.virtualpath?.(head) || (schema.nested?.[head!] && {})); return rest.length && p?.schema ? at(p.schema, rest.join('.')) : p; };
  const values = (p: any): string[] | undefined => (p?.enumValues?.length ? p.enumValues : p?.caster?.enumValues?.length ? p.caster.enumValues : p?.embeddedSchemaType?.enumValues?.length ? p.embeddedSchemaType.enumValues : undefined);

  for (const c of configs) {
    const def = resources.find((r) => r.key === c.key);
    if (!def) { problems.push(`${c.key}: no such resource`); continue; }
    const schema = def.model.schema;
    const check = (where: string, s: any, f: any) => {
      const p = at(s, f.key);
      if (!p) { problems.push(`${c.key}.${where}: ${f.key} does not exist`); return; }
      const allowed = values(p);
      for (const o of f.options ?? []) if (allowed && !allowed.includes(o)) problems.push(`${c.key}.${where}: ${f.key} does not allow "${o}"`);
      if (f.columns) for (const col of f.columns) check(`${where}.${f.key}`, p.schema, col);
    };
    const fields = c.sections.flatMap((s: any) => s.fields);
    for (const f of fields) { check('form', schema, f); if (def.readOnly?.includes(f.key)) problems.push(`${c.key}.form: ${f.key} is read-only`); }
    for (const f of [...c.columns, ...(c.derived ?? [])]) { check('view', schema, f); if (f.sub) check('view', schema, { key: f.sub }); }
    // 'overdue' is a query flag computed by the API, not a stored field.
    for (const f of (c.filters ?? []).filter((x: any) => x.key !== 'overdue')) check('filter', schema, f);
    for (const f of [...(c.highlights ?? []), ...(c.cards?.facts ?? []), ...(c.cards?.sub ? [c.cards.sub] : [])]) check('cards', schema, f);
    if (c.insight?.split && !values(at(schema, c.insight.split.key))?.length) problems.push(`${c.key}.insight: ${c.insight.split.key} is not an enum`);
    if (c.insight?.due && at(schema, c.insight.due.key)?.instance !== 'Date') problems.push(`${c.key}.insight: ${c.insight.due.key} is not a date`);
    // Every status must be in the pipeline, or records would drop out of the counts.
    if (c.insight?.pipeline) assert.deepEqual([...c.insight.pipeline].sort(), [...values(at(schema, 'status'))!].sort(), `${c.key}.insight.pipeline`);
    check('title', schema, { key: c.titleKey });
    for (const r of c.related ?? []) {
      const other = resources.find((x) => x.key === r.resource);
      if (!other) { problems.push(`${c.key}.related: ${r.resource} missing`); continue; }
      for (const f of [{ key: r.param }, ...r.columns]) if (!at(other.model.schema, f.key)) problems.push(`${c.key}.related.${r.resource}: ${f.key} does not exist`);
    }
    if (!c.noCreate) schema.eachPath((key: string, p: any) => {
      const form = fields.some((f: any) => f.key === key || key.startsWith(`${f.key}.`) || f.key.startsWith(`${key}.`));
      if (p.isRequired && p.defaultValue === undefined && !form && !['company', 'code', 'createdBy'].includes(key)) problems.push(`${c.key}: required ${key} is missing from the form`);
    });
  }
  assert.deepEqual(problems, []);
});
