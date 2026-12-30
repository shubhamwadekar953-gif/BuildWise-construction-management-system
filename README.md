# BuildWise

Construction management for projects, sites, people, materials, money and compliance.

- **Web application:** Angular 14, Angular Material and CDK, Bootstrap grid, Chart.js (this folder)
- **Mobile app:** the same application, installable on Android, iPhone, Windows and Mac
- **API:** Node.js, Express, TypeScript, MongoDB with Mongoose, Socket.IO ([server/](server/))

More detail: [architecture, modules, database and API](docs/ARCHITECTURE.md) · [roadmap, assumptions and advanced features](docs/ROADMAP.md)

## Run it on your computer

You need Node.js 24, the version used for deployment; 20 also works for development. MongoDB is not required: the first start downloads one for development (about 880 MB, once) and keeps its data in `server/.data`.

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

The demo company has six projects with photos, drawings, documents, two months of attendance and a year of payments. The photos are samples with open licences; see [image credits](docs/IMAGE-CREDITS.md) and replace them with your own before you use BuildWise commercially.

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

## Mobile app

On a phone BuildWise has a bottom bar with the screens each role needs most, a quick-action button for site work (photos, daily report, check-in, muster, safety) and lists that fit the screen. Once the website runs over HTTPS, people install it from the browser; the **Mobile app** page in the account menu explains how.

**Try the installed app on this computer.** The installable version only exists in the production build. With the database and API running:

```bash
npm run build
npm run preview     # http://localhost:4300, then use the install icon in Chrome or Edge
```

**Try it in a phone's browser.** Run `npm run start:phone` instead of `npm start` and open `http://<address of this computer>:4200` on the same Wi-Fi. This lets everyone on that network reach the demo, so stop it afterwards. Installing and location check-in do not work this way, because phones require HTTPS for both.

The app opens without a connection and says so, but it stores no company data on the phone. Records need a connection.

## Tests

```bash
npm run test:ci              # Angular unit tests, headless Chrome
npm --prefix server test     # API tests against a temporary MongoDB
npm --prefix server run typecheck
```

The API suite includes a contract test. It fails when a screen refers to a field, option or filter that the API does not have.

## Configuration

The API reads its settings from environment variables or `server/.env`; see [server/.env.example](server/.env.example). E-mail and S3 storage are optional. Without SMTP, notifications still appear in the application, but "Forgot password" cannot deliver its link.

## Deploy

Choose one:

- [Vercel, Render and MongoDB Atlas](docs/DEPLOY-VERCEL.md): web application on Vercel, API in a container on Render, managed database.
- [Your own server](docs/DEPLOYMENT.md) with Docker Compose: settings, first administrator, health checks, logs, backups and rollback.
