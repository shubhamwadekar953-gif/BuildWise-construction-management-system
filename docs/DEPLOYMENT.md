# Deployment

This guide installs BuildWise on one Linux server with Docker Compose. For Vercel, see [the Vercel guide](DEPLOY-VERCEL.md). Start with staging, and use the same steps for production once staging has passed.

> The container files have been reviewed but never run, because Docker was not available during development. The first staging installation is their real test.

## What runs

| Container | Purpose | Reachable from |
| --- | --- | --- |
| `web` | nginx: application files, proxy to the API | Your HTTPS proxy, on `WEB_PORT` |
| `api` | Node.js API, live updates, daily reminders | `web` only |
| `mongo` | MongoDB, a replica set with one member | `api` only, on a private network |

The bundled database has no password. Its protection is the private network, so never publish its port. If you need database logins, encryption or point-in-time recovery, use a managed MongoDB replica set and set `MONGODB_URI`.

## Before you start

- A Linux server with Docker Engine and Compose v2. Begin with 2 CPUs, 4 GB of memory and 40 GB of disk, then adjust to what you measure.
- A host name such as `staging.buildwise.example.com`.
- An HTTPS proxy (Caddy, nginx, Traefik or a load balancer) that forwards to `WEB_PORT`, supports WebSockets, and sets `X-Forwarded-For`.
- A firewall that opens only 80, 443 and SSH. Docker publishes ports past some host firewalls, so also block `WEB_PORT` at the provider's firewall.

## Install staging

```bash
cp .env.staging.example .env.staging
chmod 600 .env.staging                # then set JWT_ACCESS_SECRET and APP_URL
export RELEASE=$(git rev-parse --short HEAD)
docker compose --env-file .env.staging up -d --build
docker compose --env-file .env.staging ps
```

`RELEASE` labels the images and every log line. Set it in the terminal as shown, because a value there wins over the file.

Create the first company and administrator, once:

```bash
export SETUP_COMPANY="Staging company" SETUP_NAME="Your name" SETUP_EMAIL="you@company.com"
read -rs SETUP_PASSWORD && export SETUP_PASSWORD
docker compose --env-file .env.staging exec \
  -e SETUP_COMPANY -e SETUP_NAME -e SETUP_EMAIL -e SETUP_PASSWORD api npm run bootstrap
unset SETUP_PASSWORD
```

The demo company cannot be loaded here: the seed refuses to run in production mode, and staging uses production mode on purpose.

## Settings

| Setting | Staging | Production |
| --- | --- | --- |
| `COMPOSE_PROJECT_NAME` | `buildwise-staging` | leave out, or `buildwise` |
| `JWT_ACCESS_SECRET` | its own value | a different value |
| `MONGO_DB` | `buildwise_staging` | `buildwise` |
| `COOKIE_SECURE` | `true` | `true` |
| `TRUST_PROXY` | number of proxies in front of the API: 2 with an HTTPS proxy | same |
| `LOG_LEVEL` | `debug` | `info` |
| `SMTP_*` | empty, or a test inbox | your mail provider |

The API refuses to start in production mode without `MONGODB_URI` and its own `JWT_ACCESS_SECRET`. Changing that secret signs everyone out for a moment; their sessions renew on their own.

The Angular build has no settings of its own. It calls the API on its own address, so staging and production use the same build.

## Health checks

| Address | Meaning | Use it for |
| --- | --- | --- |
| `/healthz` | nginx answers | Web container |
| `/api/v1/health/live` | The API process answers | Deciding on a restart |
| `/api/v1/health/ready` | The API can reach its database; 503 when it cannot | Uptime monitor, load balancer |

Point an external uptime monitor at `/api/v1/health/ready`, once a minute.

## Logs

The API writes one JSON line per request to standard output. Each has a time, level, release, user id, status and request id. Passwords, tokens and cookies are not logged.

```bash
docker compose --env-file .env.staging logs -f api
docker compose --env-file .env.staging logs --no-log-prefix api | grep '"level":"error"'
```

Every response carries `X-Request-Id`. Search the log for it to find the matching request and error. Docker keeps five files of 10 MB per container. Send them to a log service if you need more history.

## Backups

```bash
deploy/backup.sh .env.staging
```

The script saves the database and uploaded files together, with checksums, in `backups/<database>/<time>`. It pauses the API for a few seconds so that both match. Backups older than 14 days are removed after a new one succeeds.

Run it every night, for example at 02:30:

```cron
30 2 * * * cd /opt/buildwise && deploy/backup.sh .env >> /var/log/buildwise-backup.log 2>&1
```

- **Copy backups to another place.** A backup on the same server is lost with the server. Encrypt the copy, because it contains personal data.
- You can lose up to one day of work with a nightly backup. Back up more often, or use a managed database, if that is too much.
- With `STORAGE_DRIVER=s3` the files are in your bucket. Turn on versioning there.
- With an external `MONGODB_URI` the script stops with a message. Use the provider's backups.

### Restore

This erases the current data of that environment, and asks for confirmation first.

```bash
deploy/restore.sh .env.staging backups/buildwise_staging/20270115T023000Z
```

Practise this on staging before going live, and then every three months. A backup that was never restored is not proven.

## Update and roll back

```bash
deploy/backup.sh .env.staging
git fetch && git checkout <commit>
export RELEASE=$(git rev-parse --short HEAD)
docker compose --env-file .env.staging up -d --build
```

To roll back, check out the previous commit and repeat the last two commands. Restore the backup only if the new version changed data in a way the old one cannot read.

## Staging acceptance

- [ ] CI passes for this commit, including the two image builds
- [ ] All containers are healthy, and `/api/v1/health/ready` returns 200 over HTTPS
- [ ] Sign-in works and survives a page reload (this proves the secure cookie and proxy settings)
- [ ] The audit log shows real visitor addresses, not the proxy's (this proves `TRUST_PROXY`)
- [ ] Two people see each other's changes without reloading (this proves WebSockets through your proxy)
- [ ] Upload, download, PDF and Excel export work
- [ ] The app installs on one Android phone and one iPhone, takes a photo and checks in on site
- [ ] An e-mail reaches the test inbox, if SMTP is set
- [ ] A backup was restored and its records were checked
- [ ] The server restarts and everything comes back by itself
- [ ] Each role was tried by someone who does that job
- [ ] The accountant confirmed the assumptions in the [roadmap](ROADMAP.md)

## Known limits

- Run one `api` container per environment. More need a shared socket adapter and rate-limit store.
- `/api/docs` is switched off in production. Set `API_DOCS=true` for the API to publish it.
