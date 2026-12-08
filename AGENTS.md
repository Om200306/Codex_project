# ShopLedger Agent and Developer Instructions

## Project overview

ShopLedger is a CommonJS Node.js/Express POS application for product sales, inventory, GST pricing, customer Khata credit, settlements, reports, and printable invoices.

- Server entry point: `server.js`
- Browser entry point: `public/index.html` with `public/js/app.js`
- HTTP routes: `routes/`
- Business logic: `lib/`
- Persistent state: `data/db.json`
- Package metadata: `package.json`

Read `README.md` and the relevant source files before making changes. Do not infer behavior from filenames alone.

## Working rules

- Keep changes narrowly scoped to the requested task.
- Do not rename, move, or restructure existing files unless explicitly requested.
- Do not add dependencies or change configuration without explicit approval.
- Do not commit secrets, credentials, tokens, or the configured admin key.
- Treat `data/db.json` as mutable sample/runtime data. Back it up before manual write-endpoint testing and never use it as a test fixture.
- Prefer in-memory fixtures for tests. Tests must not read or write `data/db.json`.
- Preserve unrelated user changes in the working tree.
- Use `apply_patch` for source and documentation edits.
- Do not run destructive cleanup commands against the repository or broad filesystem paths.

## Architecture conventions

The application has no ORM, database server, controller framework, authentication middleware, background worker, queue, migration system, or frontend build step.

- `server.js` owns Express setup, JSON parsing, static-file serving, router mounting, and the printable invoice route.
- `routes/*.js` owns HTTP input/output and status codes. Keep reusable business rules out of route handlers.
- `lib/*.js` owns domain logic:
  - `store.js`: synchronous reads/writes and audit entries.
  - `orders.js`: order creation, lookup, filtering, and cancellation.
  - `inventory.js`: stock checks, deductions, releases, and summaries.
  - `pricing.js`: checkout subtotal, discount, HSN GST, and total calculation.
  - `tax.js`: HSN slab lookup and CGST/SGST split.
  - `coupons.js`: coupon normalization, validation, and capped discounts.
  - `ledger.js`: Khata balances, credit limits, reversals, and settlements.
  - `invoice.js`: printable invoice figures and HTML rendering.
  - `reports.js`: dashboard and GST reconciliation reports.
  - `dates.js`: application date formatting and filter normalization.
- `public/` owns presentation and API calls; it must not become the source of truth for billing rules.

## Totals, GST, coupons, and invoices

Checkout in `routes/orders.js` uses `pricing.subtotal()`, `coupons.validate()`, and `pricing.computeTotals()`.

`pricing.computeTotals()` applies coupon discounts to the subtotal, apportions the discount across lines, resolves each line’s HSN rate through `tax.getRateForItem()`, calculates tax on the discounted taxable value, and splits GST using `tax.splitCgstSgst()`.

Invoice calculations in `lib/invoice.js` must remain aligned with checkout. `invoice.computeInvoiceFigures()` currently delegates to `pricing.computeTotals()` and `invoice.render()` formats those figures as HTML. If pricing behavior changes, update or test the shared pricing path first; do not introduce a second independent GST or coupon algorithm.

## Adding features

- New API endpoint: add it to the appropriate file in `routes/`.
- New business rule: add or update the appropriate module in `lib/`.
- New product/customer/order fixture: change `data/db.json` only when the task explicitly requires sample-data changes.
- New browser behavior: update `public/index.html` and/or `public/js/app.js`.
- New styling: update `public/css/style.css`.
- New tests: add files under `test/` using `node:test` and `node:assert` unless the task specifies otherwise.

When changing an endpoint, document its request shape, response shape, and error behavior in `README.md` if documentation updates are in scope.

## Testing and verification

The `npm test` script is currently a placeholder and exits with failure. Use the supported Node test runner directly:

```bash
node --test
```

For a single test file:

```bash
node --test test/invoice.test.js
```

For syntax validation without installing or starting anything:

```bash
node --check server.js
for f in config.js lib/*.js routes/*.js public/js/app.js test/*.js; do node --check "$f"; done
```

For changes that affect persistence or HTTP behavior, use an isolated copy of the project and a backup of `data/db.json`. Do not use mutating API calls against the original checkout unless explicitly requested.

## Data and security cautions

- `lib/store.js` synchronously rewrites the entire `data/db.json` file; there is no transaction, lock, or atomic-write protection.
- The admin export credential is hardcoded in `config.js`; never expose its value in documentation, logs, tests, or responses.
- There is no general authentication or authorization layer.
- `/api/admin/export` returns the complete database when its query key matches the configured key.
- Validate quantities, identifiers, status values, payment modes, and monetary values at API boundaries when modifying related code.
- Preserve the existing `DD/MM/YYYY` storage convention unless a migration is explicitly planned.

## Change review checklist

Before finishing a change:

1. Confirm only requested files changed.
2. Check that new paths and function names exist.
3. Run focused tests, then `node --test` when applicable.
4. Run syntax checks for changed JavaScript files.
5. Verify that `data/db.json` was not mutated unintentionally.
6. Check that checkout totals and printable invoice totals still agree.
7. Report any command that could not be run and why.

