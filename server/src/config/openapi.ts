import type { ResourceDefinition } from '../interfaces/resource';
import { resources } from '../resources/registry';
import { writableFields } from '../services/resource.service';

const typeOf = (t: any): Record<string, unknown> => {
  const base = t.schema ? { type: 'array', items: { type: 'object', properties: Object.fromEntries(Object.entries<any>(t.schema.paths).filter(([k]) => k !== '_id').map(([k, v]) => [k, typeOf(v)])) } }
    : t.instance === 'Number' ? { type: 'number' } : t.instance === 'Boolean' ? { type: 'boolean' } : t.instance === 'Date' ? { type: 'string', format: 'date-time' }
    : t.instance === 'Array' ? { type: 'array', items: { type: 'string' } } : { type: 'string' };
  return { ...base, ...(t.enumValues?.length ? { enum: t.enumValues } : {}), ...(t.options?.ref ? { description: `${t.options.ref} id` } : {}) };
};
const json = (schema: object) => ({ content: { 'application/json': { schema } } });
const ok = (description: string, schema?: object) => ({ description, ...(schema ? json(schema) : {}) });
const id = { name: 'id', in: 'path', required: true, schema: { type: 'string' } };
const q = (name: string, description: string) => ({ name, in: 'query', description, schema: { type: 'string' } });

function resourcePaths(def: ResourceDefinition) {
  const tags = [def.label];
  const ref = { $ref: `#/components/schemas/${def.key}` };
  const m = def.methods ?? ['create', 'update', 'delete'];
  const p = `/${def.key}`;
  const paths: Record<string, any> = {
    [p]: {
      get: { tags, summary: `List ${def.label.toLowerCase()} records`, parameters: [q('page', 'Page number'), q('pageSize', 'Up to 100'), q('sort', 'Field name, prefix with - for descending'), q('search', `Searches code, ${def.search.join(', ')}`), q('from', 'Date from'), q('to', 'Date to')], responses: { 200: ok('Page of records', { type: 'object', properties: { items: { type: 'array', items: ref }, total: { type: 'integer' }, page: { type: 'integer' }, pageSize: { type: 'integer' } } }) } },
      ...(m.includes('create') ? { post: { tags, summary: `Create ${def.label.toLowerCase()}`, requestBody: json(ref), responses: { 201: ok('Created', ref), 422: { $ref: '#/components/responses/Error' } } } } : {}),
    },
    [`${p}/stats`]: { get: { tags, summary: 'Counts by status', responses: { 200: ok('Statistics') } } },
    [`${p}/export`]: { get: { tags, summary: 'Export the filtered list', parameters: [q('format', 'xlsx or pdf')], responses: { 200: ok('File') } } },
    [`${p}/{id}`]: {
      get: { tags, summary: `Get ${def.label.toLowerCase()}`, parameters: [id], responses: { 200: ok('Record', ref), 404: { $ref: '#/components/responses/Error' } } },
      ...(m.includes('update') ? { patch: { tags, summary: `Update ${def.label.toLowerCase()}`, parameters: [id], requestBody: json(ref), responses: { 200: ok('Updated', ref), 409: { $ref: '#/components/responses/Error' } } } } : {}),
      ...(m.includes('delete') ? { delete: { tags, summary: `Delete ${def.label.toLowerCase()}`, parameters: [id], responses: { 204: ok('Deleted'), 409: { $ref: '#/components/responses/Error' } } } } : {}),
    },
    [`${p}/{id}/history`]: { get: { tags, summary: 'Change history', parameters: [id], responses: { 200: ok('Audit entries') } } },
    [`${p}/{id}/comments`]: { get: { tags, summary: 'Comments', parameters: [id], responses: { 200: ok('Comments') } }, post: { tags, summary: 'Add comment', parameters: [id], requestBody: json({ type: 'object', properties: { body: { type: 'string' } } }), responses: { 201: ok('Created') } } },
    [`${p}/{id}/attachments`]: { get: { tags, summary: 'Attachments', parameters: [id], responses: { 200: ok('Files') } }, post: { tags, summary: 'Attach file', parameters: [id], requestBody: { content: { 'multipart/form-data': { schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } } } } }, responses: { 201: ok('Attached') } } },
  };
  for (const t of def.transitions ?? []) paths[`${p}/{id}/transitions/${t.name}`] = { post: { tags, summary: `${t.label} (${t.from.join(' / ')} → ${t.to})`, parameters: [id], requestBody: json({ type: 'object', properties: { note: { type: 'string' } } }), responses: { 200: ok('Updated', ref), 409: { $ref: '#/components/responses/Error' } } } };
  return paths;
}

const plain = (method: string, path: string, tag: string, summary: string) => ({ path, method, tag, summary });
const EXTRA = [
  plain('post', '/auth/login', 'Auth', 'Sign in'), plain('post', '/auth/refresh', 'Auth', 'Rotate the refresh cookie'), plain('post', '/auth/logout', 'Auth', 'Sign out'), plain('get', '/auth/me', 'Auth', 'Current user and permissions'), plain('patch', '/auth/me', 'Auth', 'Update profile'),
  plain('post', '/auth/change-password', 'Auth', 'Change password'), plain('post', '/auth/forgot-password', 'Auth', 'Request a reset link'), plain('post', '/auth/reset-password', 'Auth', 'Set a new password'),
  plain('get', '/dashboard', 'Dashboard', 'Dashboard for the caller’s role'), plain('get', '/search', 'Search', 'Global search'), plain('get', '/approvals', 'Approvals', 'Everything waiting for the caller'), plain('get', '/lookups/{resource}', 'Search', 'Selector options'),
  plain('get', '/notifications', 'Notifications', 'List'), plain('post', '/notifications/read-all', 'Notifications', 'Mark all read'), plain('post', '/notifications/{id}/read', 'Notifications', 'Mark read'),
  plain('post', '/files', 'Files', 'Upload'), plain('get', '/files/{id}', 'Files', 'Download'), plain('delete', '/files/{id}', 'Files', 'Remove attachment'),
  plain('get', '/company', 'Administration', 'Company profile and settings'), plain('patch', '/company', 'Administration', 'Update company'), plain('get', '/companies', 'Administration', 'All companies (platform)'), plain('post', '/companies', 'Administration', 'Onboard company (platform)'), plain('patch', '/companies/{id}/status', 'Administration', 'Activate or suspend (platform)'),
  plain('get', '/roles', 'Administration', 'Roles'), plain('post', '/roles', 'Administration', 'Create role'), plain('get', '/roles/permissions', 'Administration', 'Permission catalogue'), plain('put', '/roles/{id}', 'Administration', 'Update role'), plain('delete', '/roles/{id}', 'Administration', 'Delete role'), plain('get', '/audit-logs', 'Administration', 'Audit log'),
  plain('post', '/purchases/{id}/receive', 'Purchase order', 'Receive goods into stock'), plain('get', '/attendance/muster', 'Attendance record', 'Muster sheet'), plain('post', '/attendance/muster', 'Attendance record', 'Save muster sheet'), plain('get', '/attendance/clock', 'Attendance record', 'Own check-in state'), plain('post', '/attendance/clock', 'Attendance record', 'Geolocated check-in or check-out'),
  plain('get', '/schedule/gantt', 'Activity', 'Gantt data with critical path'), plain('get', '/photos', 'Project photos', 'Photos of one or all visible projects'), plain('get', '/photos/{id}/image', 'Project photos', 'Photo, up to 2000 pixels'), plain('get', '/photos/{id}/medium', 'Project photos', 'Photo, up to 1280 pixels'), plain('get', '/photos/{id}/thumb', 'Project photos', 'Thumbnail, up to 640 pixels'), plain('patch', '/photos/{id}', 'Project photos', 'Edit details, share with the client or make it the cover'), plain('delete', '/photos/{id}', 'Project photos', 'Delete photo'), plain('post', '/projects/{id}/photos', 'Project photos', 'Add photo'), plain('get', '/files/{id}/preview', 'Files', 'Small preview of an image file'),
  plain('get', '/projects/{id}/financials', 'Project', 'Budget against actual cost'),
  plain('get', '/reports', 'Reports', 'Available reports'), plain('get', '/reports/{key}', 'Reports', 'Run or export a report'), plain('get', '/insights', 'Reports', 'Delay, material, equipment and supplier insights'), plain('post', '/insights/cost-estimate', 'Reports', 'Parametric cost estimate'),
  plain('get', '/channels', 'Messaging', 'Conversations'), plain('post', '/channels', 'Messaging', 'Start conversation'), plain('get', '/channels/contacts', 'Messaging', 'People'), plain('get', '/channels/{id}/messages', 'Messaging', 'Messages'), plain('post', '/channels/{id}/messages', 'Messaging', 'Send message'), plain('post', '/channels/{id}/read', 'Messaging', 'Mark read'),
];

/** Built from the live registry and schemas, so the documentation cannot drift from the code. */
export function openApiDocument() {
  const paths: Record<string, any> = Object.assign({}, ...resources.map(resourcePaths));
  for (const e of EXTRA) (paths[e.path] ??= {})[e.method] = { tags: [e.tag], summary: e.summary, parameters: [...e.path.matchAll(/\{(\w+)\}/g)].map((m) => ({ ...id, name: m[1] })), responses: { 200: ok('Success') } };
  return {
    openapi: '3.0.3',
    info: { title: 'BuildWise API', version: '1.0.0', description: 'Construction management REST API. Authenticate with POST /auth/login and send the access token as a Bearer token.' },
    servers: [{ url: '/api/v1' }],
    security: [{ bearer: [] }],
    components: {
      securitySchemes: { bearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
      responses: { Error: ok('Error', { $ref: '#/components/schemas/Error' }) },
      schemas: {
        Error: { type: 'object', properties: { code: { type: 'string' }, message: { type: 'string' }, errors: { type: 'array', items: { type: 'object', properties: { field: { type: 'string' }, message: { type: 'string' } } } } } },
        ...Object.fromEntries(resources.map((d) => [d.key, { type: 'object', properties: Object.fromEntries(writableFields(d).filter((f) => d.model.schema.path(f)).map((f) => [f, typeOf(d.model.schema.path(f))])) }])),
      },
    },
    paths,
  };
}
