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

Full guide, including configuration, the HTTPS certificate, Docker and troubleshooting: **[docs/getting-started.md](docs/getting-started.md)**.

Quick start (Node 22, Docker; `server/.env` as described in the guide):

```bash
npm install && npm --prefix server install && npm --prefix client install
cd server && npm run db:up && npm run seed:dev && cd ..
npm run dev        # client https://localhost:5173, API https://localhost:3000/api
```

Tests: `cd server && npm test`. Full stack in Docker: `docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d --build` (needs `DOCKER_MONGO_URI` in the root `.env`).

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
└── docs/            # getting started, architecture, API reference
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
