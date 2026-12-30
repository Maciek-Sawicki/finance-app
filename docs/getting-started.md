# Getting started

How to run Cashora locally for development, run the tests, and run the whole stack in Docker.

- [Requirements](#requirements)
- [Local development](#local-development)
- [Configuration reference](#configuration-reference)
- [HTTPS certificate](#https-certificate)
- [Tests](#tests)
- [Full stack in Docker](#full-stack-in-docker)
- [Working with the database](#working-with-the-database)
- [Troubleshooting](#troubleshooting)

## Requirements

- **Node.js 22** (the same as CI and the Docker images) and npm.
- **Docker** with Docker Compose, for the local MongoDB and the full stack.
- **OpenSSL**, only if you need to generate the HTTPS certificate.

MongoDB has to run as a replica set, because transfers, CSV imports, sign-up and the cron jobs use multi-document transactions. The provided `docker-compose.dev.yml` and MongoDB Atlas both are one. A plain standalone `mongod` won't work.

## Local development

The server and the client run on your machine; MongoDB runs in Docker.

| What | Where |
|------|-------|
| Client (Vite) | `https://localhost:5173` |
| API | `https://localhost:3000/api` |
| MongoDB | `localhost:27018` (replica set `rs0`) |

### 1. Install dependencies

```bash
npm install                    # repository root: `concurrently` for `npm run dev`
cd server && npm install
cd ../client && npm install
```

### 2. Configure the server

Create `server/.env`:

```env
MONGO_URI=mongodb://localhost:27018/cashora?replicaSet=rs0
PORT=3000
JWT_SECRET=<a long random string>
NODE_ENV=development
CLIENT_URL=https://localhost:5173
DEV_AUTO_LOGIN_EMAIL=dev@cashora.local
```

All variables are described in the [configuration reference](#configuration-reference). The server and the client both need the certificate in `server/certs/`. If it isn't there yet, [create it](#https-certificate).

### 3. Start MongoDB and create the dev user

```bash
cd server
npm run db:up      # docker compose -f ../docker-compose.dev.yml up -d --wait
npm run seed:dev   # creates dev@cashora.local / devpassword, fetches exchange rates
```

`seed:dev` is safe to run again: it skips the user if it exists and only fetches rates when there are none.

Optionally fill that user with 13 months of mock data (accounts, transactions, transfers, budgets, recurring rules):

```bash
npm run seed:mock              # refuses if the user already has transactions
npm run seed:mock -- --reset   # deletes that user's data first, then seeds again
```

It also sets the user's default currency to PLN. Dates are relative to today, so reseed when the data gets old.

### 4. Run the app

From the repository root, both at once:

```bash
npm run dev
```

Or separately, in two terminals: `cd server && npm run dev` (restarts on file changes) and `cd client && npm run dev`.

Open `https://localhost:5173`.

The certificate is self-signed, so the browser warns about it. You also have to accept it once for the API: open `https://localhost:3000/api/auth/me` and proceed past the warning. Until you do, every API request from the client fails without a visible error.

### Signing in

With `DEV_AUTO_LOGIN_EMAIL=dev@cashora.local` the login screen is skipped: any request without a session acts as that user. It only works when `NODE_ENV=development`, and the Docker stack always turns it off. Remove the line to test signing up and in for real (`dev@cashora.local` / `devpassword`).

## Configuration reference

### `server/.env`

Used by `npm run dev`, `npm run seed:dev` and, for `JWT_SECRET`, the Docker stack. Gitignored.

| Variable | Required | Description |
|----------|----------|-------------|
| `MONGO_URI` | yes | MongoDB connection string (a replica set). Local: `mongodb://localhost:27018/cashora?replicaSet=rs0` |
| `JWT_SECRET` | yes | Secret for signing session tokens. Changing it signs everyone out |
| `CLIENT_URL` | yes | Exact origin of the client, used for CORS. Must match the scheme too: `https://localhost:5173` when the certificate exists (Vite then serves HTTPS), `http://localhost:5173` without it |
| `PORT` | no | API port, default `5000`. The client expects `3000` |
| `NODE_ENV` | no | `development` locally. `production` makes the session cookie `Secure` and disables `DEV_AUTO_LOGIN_EMAIL` |
| `DEV_AUTO_LOGIN_EMAIL` | no | Development only: requests without a session act as this user |

The server refuses to start without `JWT_SECRET`, `CLIENT_URL` or `MONGO_URI`.

### Client

| Variable | Default | Description |
|----------|---------|-------------|
| `VITE_API_URL` | `https://localhost:3000/api` | API base URL, read at build time. The Docker image is built with `/api` (proxied by nginx) |

### `.env` in the repository root

Read by `docker compose` only, not by the app. Gitignored.

| Variable | Description |
|----------|-------------|
| `DOCKER_MONGO_URI` | Database for the server container. See [Full stack in Docker](#full-stack-in-docker) |

## HTTPS certificate

The API, the Vite dev server and nginx in Docker all use `server/certs/server.key` and `server/certs/server.cert`. To create or renew them (valid for about two years):

```bash
mkdir -p server/certs
openssl req -x509 -newkey rsa:2048 -nodes -days 825 \
  -keyout server/certs/server.key -out server/certs/server.cert \
  -subj "/CN=localhost" -addext "subjectAltName=DNS:localhost,IP:127.0.0.1"
```

Check when the current one expires with `openssl x509 -in server/certs/server.cert -noout -enddate`. After replacing it, restart the server and the client, rebuild the Docker server image, and accept the new certificate in the browser again.

## Tests

```bash
cd server && npm test
```

No database or `.env` is needed: integration tests start their own in-memory MongoDB replica set (downloaded on the first run). Use `npm test`, not plain `npx jest`. The script runs Jest with `--experimental-vm-modules`, without which the MongoDB driver can't connect and the integration tests hang.

Type checks: `npm run typecheck` in `server/`, `npm run build` in `client/` (type check plus production build). CI runs the same on every push to `main` and every pull request.

## Full stack in Docker

`docker-compose.yml` builds and runs:

- **client**: nginx with the production build of the client on `https://localhost`. Port 80 redirects to 443. It proxies `/api` to the server.
- **server**: the API, not exposed directly.

The server container always runs with `NODE_ENV=production` and `CLIENT_URL=https://localhost`, and with dev auto-login off. It takes `JWT_SECRET` from `server/.env` and its database from `DOCKER_MONGO_URI`. It needs the [certificate](#https-certificate), copied into the image and mounted into nginx.

### With the local dev MongoDB

Put the database in the root `.env` once:

```env
DOCKER_MONGO_URI=mongodb://mongo:27018/cashora?directConnection=true
```

Then:

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d --build
```

Using both files puts the server and MongoDB in one network, where the database is reachable as `mongo`. `directConnection=true` is required, because the replica set advertises itself as `localhost:27018`, which inside the server container means the container itself. This uses the same data as `npm run dev`.

### With MongoDB Atlas

```env
DOCKER_MONGO_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/cashora
```

```bash
docker compose up -d --build
```

### Everyday commands

The commands below are for the dev MongoDB variant. For Atlas, drop `-f docker-compose.dev.yml`.

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml ps            # status
docker compose -f docker-compose.yml -f docker-compose.dev.yml logs -f server # server logs
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d --build # after code changes
docker compose -f docker-compose.yml -f docker-compose.dev.yml down          # stop (keeps the data)
```

`down -v` also deletes the MongoDB volume, and all its data with it.

## Working with the database

- **Shell:** `docker exec -it finance-app-mongo-1 mongosh --port 27018 cashora`.
- **Stop or start only MongoDB:** `docker compose -f docker-compose.dev.yml stop` / `npm run db:up` (in `server/`).
- **Start from scratch:**

  ```bash
  docker compose -f docker-compose.dev.yml down -v
  cd server && npm run db:up && npm run seed:dev
  ```

  `down -v` deletes all data.
- **Exchange rates** are fetched at server startup when missing or older than 6 hours, and every 6 hours by a cron job.

## Troubleshooting

| Symptom | Cause and fix |
|---------|---------------|
| The client loads but nothing comes from the API, no error shown | The browser hasn't accepted the API's self-signed certificate. Open `https://localhost:3000/api/auth/me` and proceed. If it still fails, check that `CLIENT_URL` matches the client's origin exactly, including `https://` |
| `Missing MONGO_URI environment variable.` | `server/.env` is missing or has no `MONGO_URI` |
| `required variable DOCKER_MONGO_URI is missing a value` | Set `DOCKER_MONGO_URI` in the root `.env` (or before the command) |
| `failed to bind host port ... 27017` or `... 27018` | Another MongoDB uses the port. The dev compose file uses 27018 because 27017 is often taken by a MongoDB installed on Windows |
| `failed to bind host port ... 80` or `443` | Something else listens on that port, often a web server or another stack. Stop it, or change the `ports` of the `client` service |
| Integration tests hang or fail with `Missing required sub-document 'driver'` | Run them with `npm test`, not `npx jest` |
| `MongoServerSelectionError` in the server container | `DOCKER_MONGO_URI` isn't reachable from the container. Don't use `localhost`. For the dev MongoDB, use both compose files and add `directConnection=true` |
| Transactions fail with `Transaction numbers are only allowed on a replica set` | The database is a standalone `mongod`. Use the dev compose file or Atlas |
| `npm install` fails with `EACCES ... rename` on a `/mnt/c/...` path (WSL) | A Windows process holds a file in `node_modules`, for example a dev server started from Windows or an antivirus scan. Stop it, or delete `node_modules` and run `npm ci` |
| Browser warns that the certificate is expired | [Renew the certificate](#https-certificate) |
