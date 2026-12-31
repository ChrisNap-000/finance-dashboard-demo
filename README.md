# Personal Finance Dashboard (Showcase)

A Next.js and Supabase app that syncs bank and investment accounts through Plaid, then turns them into cash flow, budget, net worth and investment return reports. It also has a chat that answers questions by querying the database.

**[Open the live demo](https://finance-dashboard-demo-amber.vercel.app/dashboard)**. It runs only on sample data, so no account or sign-in is needed. You can also [run it locally](#run-the-demo-locally).

## What this repo is

This is a public, read-only snapshot of a private project. It exists so people can read the code and see how the app is built.

The live demo runs from this repo. The version I use with my real accounts runs from the private one, so this copy can be behind it.

## Why the working repo is private

The working repo is private because of what surrounds the code:

- **Automation logs:** scheduled jobs sync real accounts, and logs on a public GitHub repo are public too.
- **Issues and pull requests:** the app's feedback form opens issues there, and the discussions refer to real data.
- **Deployment:** the app I use with real accounts deploys from that repo. Keeping the two apart means nothing done here can affect it.

This copy started from a single new commit, so it has none of the private repo's history. Employer names, banks and similar details were replaced with made-up ones, such as "Acme Payroll" and "Northfield". All data in `public/data/` is sample data. There are no keys or credentials in this repo.

## Features

- **Dashboard:** key figures, monthly cash flow, an expandable profit and loss breakdown, and CSV export
- **Net worth:** cash and investments minus debt, by month
- **Budget:** monthly limits by category. Changing a budget doesn't rewrite past months
- **Transactions:** a filterable table with inline edits, stored separately from the bank's original values
- **Subscriptions:** finds recurring charges and price increases
- **Investments:** holdings, and returns that separate market growth from deposits
- **Loans and mortgage:** payoff tracking
- **Ask Claude:** a chat that answers questions using read-only SQL
- **Phone support:** home screen install, Face ID sign-in and push notifications

## How it's built

| Part | Technology |
|---|---|
| App | Next.js, React, TypeScript |
| Database and sign-in | Supabase (Postgres) |
| Bank data | Plaid |
| Chat | Claude API |
| Scheduled jobs | GitHub Actions |
| Hosting | Vercel |

Parts worth a look:

- `sql/`: the schema, access rules and reporting functions. Most of the business logic lives in Postgres
- `src/lib/`: calculations kept apart from the interface, with tests in `tests/`
- `scripts/`: the Plaid sync and notification jobs
- `src/app/api/`: the server routes for Plaid, the chat, feedback and notifications. The code is complete, but it's switched off when no database is configured
- `workflow-examples/`: the GitHub Actions files that run those jobs. They are outside `.github/workflows/`, so they don't run here

## Security design

- Row-level security limits each table's data to its owner, and a second sign-in factor is enforced in the database as well as the app
- Plaid access tokens are only read on the server
- The chat's queries run read-only, with the signed-in user's own permissions
- A content security policy limits which outside services the browser can contact

## Run the demo locally

```bash
npm ci
npm run dev
```

Open http://localhost:3000. No keys or settings are needed: without a database configured, the app opens straight into the sample data, and sign-in and every API route are switched off (`src/lib/showcase.ts`).

Using it with real accounts needs your own Supabase, Plaid and Anthropic keys (see `.env.example`), and some account names are written into the code.

## License

No license is included, so all rights are reserved. You're welcome to read the code, but please ask before reusing it.
