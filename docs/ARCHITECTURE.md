# Architecture

## Overview

```
Browser (Angular 14)
  │  HTTPS: /api/v1, access token in a header, refresh token in an httpOnly cookie
  │  WebSocket: /socket.io, same access token
nginx (static files, reverse proxy)
  │
Express API ── routes → controllers → services → models
  │        └─ scheduled reminders (node-cron), PDF, Excel, e-mail, file storage
MongoDB replica set (transactions)     Local disk or S3-compatible storage
```

### Why the modules are described by data

Thirty-four modules need the same things: list, filter, sort, search, export, create, edit, delete, workflow, comments, files and history. That behaviour is written once on each side.

- **API:** each module is a `ResourceDefinition` in [server/src/resources/](../server/src/resources/). It names the model, search fields, workflow, protected fields and business hooks. One service, controller and router run all of them.
- **Web:** each module is a `ResourceConfig` in `src/app/features/<name>/<name>.config.ts`. Three pages (list, form, record) render all of them, and each module is its own lazy-loaded chunk.
- **Real logic has its own code:** stock valuation, billing, procurement, scheduling, attendance, analytics and chat have dedicated services, and dedicated screens where people need them.

To add a module, add a model, a definition, permissions, a config and a route. The contract test checks that they agree.

### Photos

Project photos have their own model and routes. On upload the API turns each photo, resizes it, makes a thumbnail with `sharp`, and drops the original together with its location data. Photos are private: the web application fetches them with the access token and shows them from memory. Clients see only photos marked as shared. Pictures of materials, equipment and project types are bundled samples.

### Mobile app

The mobile app is the web application, installed from the browser. `src/manifest.webmanifest` describes it, and Angular's service worker (`ngsw-config.json`) keeps the program files, never API data. `src/app/layout/mobile.components.ts` holds the bottom bar, quick actions, connection notice and installation page. The service worker runs only in the production build.

## Folders

| Path | Content |
| --- | --- |
| `src/app/core` | Session, HTTP interceptors, guards, sockets, toasts, theme |
| `src/app/shared` | Form engine, table, charts, dialogs, pipes, directives, validators |
| `src/app/layout` | Sidebar, top bar, search, notifications, breadcrumbs, mobile app shell |
| `src/app/features` | One folder per module, plus dashboards, reports, insights and chat |
| `server/src/resources` | Module definitions and approval workflows |
| `server/src/services` | Business rules |
| `server/src/models` | Mongoose schemas and indexes |
| `server/src/{middleware,validators,routes,controllers}` | HTTP layer |
| `server/src/{jobs,sockets,scripts}` | Reminders, real-time events, seed and installation |
| `server/tests` | API, workflow, isolation, index and contract tests |

## Modules

| Area | Modules |
| --- | --- |
| Identity | Authentication, users, roles and permissions, companies, settings, audit log |
| Projects | Projects, photo gallery, sites, planning and Gantt, tasks and board, daily reports, work orders, calendar |
| People | Employees, labour, attendance (muster and check-in), contractors, clients, architects, engineers |
| Supply | Materials, inventory, stock movements, purchase orders, suppliers, equipment, maintenance |
| Finance | Budgets, expenses, invoices, payments, tenders, quotations |
| Compliance | Documents, drawings, quality control, safety |
| Service | Complaints, support, messages, notifications |
| Analysis | Five role dashboards, reports, insights, approvals inbox |

## Database

Every business document has `company`, `createdBy`, `updatedBy`, timestamps and `isDeleted`. Most have a readable `code` such as `PO-0012`, unique per company.

The table names the business entities. The exact schema names, fields and indexes are in [server/src/models/](../server/src/models/).

| Entity | Main references | Embedded |
| --- | --- | --- |
| Company | | settings |
| User | company, role, client | |
| Role | company | permissions |
| Project | client, manager, team[] | milestones |
| Site, DailyReport, Task, ScheduleItem, WorkOrder | project, site, people | measured work, checklists, dependencies |
| Labour, Employee, Attendance | site, project, user | |
| Material, Inventory, StockMovement | site, supplier | |
| PurchaseOrder, Quotation, Tender | supplier or contractor, project | line items |
| Budget, Expense, Invoice, Payment | project, party, order | cost lines, line items |
| Document, Drawing, Inspection, Incident | project, file | versions, checklists |
| Notification, Comment, AuditLog, Channel, Message | user, record | changed fields |

- Inventory is one balance per material and site. Only stock movements can change it.
- Goods receipts, payments, tender awards and other multi-document changes run in transactions. This is why MongoDB must be a replica set.
- Lists are paginated on the server, with at most 100 rows per page.

## API

The base path is `/api/v1`. The full OpenAPI description is generated from the module definitions and served at `/api/docs`.

| Request | Purpose |
| --- | --- |
| `GET /<module>?search&page&pageSize&sort&<field>&from&to` | List |
| `GET /<module>/stats`, `/export?format=xlsx\|pdf` | Status totals, export |
| `POST /<module>`, `GET\|PATCH\|DELETE /<module>/:id` | One record |
| `POST /<module>/:id/transitions/:name` | Workflow step, for example `approve` |
| `/<module>/:id/comments`, `/attachments`, `/history` | Collaboration and audit trail |
| `/auth/*`, `/dashboard`, `/approvals`, `/search`, `/insights`, `/reports/:key`, `/channels` … | Cross-module features |

Errors have one shape: `{ code, message, errors: [{ field, message }] }`.

## Security

| Topic | Approach |
| --- | --- |
| Passwords | bcrypt, cost 12, strength rules |
| Session | 15-minute access token kept in memory. Rotating refresh token in an httpOnly, SameSite=Strict cookie. Reuse of an old one ends the session |
| Authorisation | `subject:action` permissions checked by the API; the screens only hide what the API would refuse |
| Row access | Everything in the company, assigned projects only, or the client's own records |
| Tenants | The company comes from the session, never from the request body |
| Approvals | People cannot approve what they submitted. Only holders of full access can bypass this |
| Input | Validation in schemas and models, flat query strings, unknown filters refused |
| Uploads | Size limit, type checked by file content |
| HTTP | Security headers, CORS allow-list, rate limits per person and stricter ones per address for login |
| Traceability | Audit log with changed fields. Secret values are not written to it |
