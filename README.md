# Cashora

[![CI](https://github.com/Maciek-Sawicki/finance-app/actions/workflows/ci.yml/badge.svg)](https://github.com/Maciek-Sawicki/finance-app/actions/workflows/ci.yml)

A personal finance management app for tracking accounts, transactions, budgets, and spending across multiple currencies.

## Tech Stack

**Frontend** — React 19 + TypeScript, Vite, Tailwind CSS, shadcn/ui, React Router v7, Recharts, Axios

**Backend** — Node.js, Express 5, MongoDB + Mongoose, JWT auth via httpOnly cookie, node-cron

## Features

- Multi-account management with live balance calculation
- Income / expense / transfer transactions
- Custom categories with favorites
- Budgets with real-time progress tracking
- Recurring transactions (daily, weekly, monthly, custom)
- CSV import with category mapping
- Exchange rate updates via cron job
- Multi-currency support with automatic conversion
- Dashboard summary (monthly income/expense/profit) and top-category breakdown

## Getting Started

### Local development

```bash
# Install dependencies
cd server && npm install
cd ../client && npm install

# Run both (from root)
npm run dev
```

Requires a `.env` file in `server/`:

```env
MONGO_URI=mongodb://localhost:27018/cashora?replicaSet=rs0
PORT=3000
JWT_SECRET=your_secret
NODE_ENV=development
CLIENT_URL=http://localhost:5173
# optional, development only: requests without a session act as this user (no login screen)
DEV_AUTO_LOGIN_EMAIL=dev@cashora.local
```

Local MongoDB (a single-node replica set, since transfers, imports and cron jobs use transactions) and a seeded user:

```bash
cd server
npm run db:up      # docker compose -f ../docker-compose.dev.yml up -d
npm run seed:dev   # creates dev@cashora.local / devpassword and fetches exchange rates
```

Tests (`cd server && npm test`) need no database: integration tests start their own in-memory MongoDB replica set. Run them through `npm test` rather than plain `npx jest`. The script starts Jest with `--experimental-vm-modules`, because the MongoDB driver loads a module with dynamic `import()`, which Jest only supports with that flag. Without it the driver connects with empty client metadata, MongoDB rejects the handshake and the integration tests hang.

### Docker

App available at `http://localhost`. The server container runs with `NODE_ENV=production` (so no dev auto-login) and reads its database from `DOCKER_MONGO_URI`, because `localhost` in `server/.env` would point at the container itself:

```bash
DOCKER_MONGO_URI="mongodb+srv://..." docker compose up --build
```

## Project Structure

```
finance-app/
├── client/          # React frontend
│   └── src/
│       ├── components/
│       ├── contexts/
│       ├── pages/
│       └── services/
├── server/          # Express backend
│   ├── routes/
│   ├── controllers/
│   ├── services/
│   ├── repositories/
│   ├── models/
│   ├── middleware/
│   └── cron/
└── docs/            # API documentation
```

## API Docs

See [`docs/`](./docs) for full endpoint reference, and [`docs/architecture.md`](./docs/architecture.md) for how the backend is put together (layers, soft delete, auth, ownership checks, rate limiting).

- [Authentication](./docs/auth.md)
- [Accounts](./docs/accounts.md)
- [Transactions](./docs/transactions.md)
- [Categories](./docs/categories.md)
- [Budgets](./docs/budgets.md)
- [Recurring Transactions](./docs/recurring-transactions.md)
- [Imports](./docs/imports.md)
- [Summary & Analytics](./docs/summary.md)
- [Exchange Rates](./docs/exchange-rates.md)
- [Settings](./docs/settings.md)
