# BuildWise

Construction management for projects, sites, people, materials, money and compliance.

- **Web application:** Angular 14, Angular Material and CDK, Bootstrap grid, Chart.js (this folder)
- **API:** Node.js, Express, TypeScript, MongoDB with Mongoose, Socket.IO ([server/](server/))

More detail: [architecture, modules, database and API](docs/ARCHITECTURE.md) · [roadmap, assumptions and advanced features](docs/ROADMAP.md)

## Run it on your computer

You need Node.js 20. MongoDB is not required: the first start downloads one for development (about 880 MB, once) and keeps its data in `server/.data`.

```bash
npm install
npm --prefix server install
```

Then use three terminals:

```bash
npm run db      # 1. database on port 27018
npm run seed    # 2. demo company, once, while the database runs
npm run api     # 2. API on http://localhost:3000, documentation at /api/docs
npm start       # 3. application on http://localhost:4200
```

`npm run seed` refuses to touch a database that already has data. `npm run seed -- --reset` erases it and starts again.

### Demo accounts

The password for every account is `BuildWise@2026`. The seed does not run in production.

| E-mail | Role |
| --- | --- |
| `super@sahyadri.example` | Platform operator, all companies |
| `admin@sahyadri.example` | Company administrator |
| `pm@sahyadri.example`, `pm2@…` | Project manager |
| `engineer@sahyadri.example`, `engineer2@…` | Site engineer |
| `supervisor@sahyadri.example` | Site supervisor |
| `architect@sahyadri.example` | Architect |
| `accounts@sahyadri.example` | Accountant |
| `client@sahyadri.example` | Client |

## Tests

```bash
npm run test:ci              # Angular unit tests, headless Chrome
npm --prefix server test     # API tests against a temporary MongoDB
npm --prefix server run typecheck
```

The API suite includes a contract test. It fails when a screen refers to a field, option or filter that the API does not have.

## Configuration

The API reads its settings from environment variables or `server/.env`; see [server/.env.example](server/.env.example). E-mail and S3 storage are optional. Without SMTP, notifications still appear in the application, but "Forgot password" cannot deliver its link.

## Deploy with Docker

```bash
cp .env.example .env         # set JWT_ACCESS_SECRET and APP_URL
docker compose up -d --build
```

Create the first company and its super admin. This works once, on an empty database:

```bash
export SETUP_COMPANY="Your company" SETUP_NAME="Your name" SETUP_EMAIL="you@company.com"
read -rs SETUP_PASSWORD && export SETUP_PASSWORD
docker compose exec -e SETUP_COMPANY -e SETUP_NAME -e SETUP_EMAIL -e SETUP_PASSWORD api npm run bootstrap
```

Before going live:

- Put an HTTPS proxy in front of `WEB_PORT`. Login cookies are only sent over HTTPS unless `COOKIE_SECURE=false`.
- Back up the `mongo-data` and `uploads` volumes. Nothing here does that for you.
- Run one API container. Several need the Socket.IO Redis adapter, a shared rate-limit store and `ENABLE_JOBS=false` on all but one.
