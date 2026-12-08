# ShopLedger

ShopLedger is a small internal billing and store-operations application for a kirana and wholesale shop. It combines a browser-based point-of-sale (POS) screen with inventory tracking, GST-aware pricing, customer credit (`Khata`) accounts, printable invoices, order history, and reconciliation reports.

The application is implemented as a Node.js/Express server with a static frontend. Its data store is the local JSON file [`data/db.json`](data/db.json), so it is simple to run locally but is not designed for concurrent, multi-instance, or production-scale use without further hardening.

## Key Features

- Product catalog with SKU, category, unit, HSN code, GST percentage, physical stock, reserved stock, and sellable stock.
- POS order creation for cash, UPI, or registered-customer `Khata` billing.
- Cart total preview with coupon validation and HSN-based GST calculation.
- Stock checks before an order is committed and stock deduction after a successful order.
- Customer credit limits, Khata balance tracking, settlements, and settlement history.
- Order search, status filtering, date filtering, cancellation, and printable HTML tax invoices.
- Dashboard KPIs for revenue, GST, discounts, orders, Khata receivables, and inventory health.
- Accountant reconciliation comparing stored order totals with the separate invoice calculation.
- JSON export protected by the configured admin key.

The repository does not contain implemented user login, role-based authorization, database migrations, scheduled jobs, queues, automated tests, PDF invoice generation, or an admin reset endpoint.

## Technology Stack

| Technology | Purpose | Where It Is Used |
|---|---|---|
| JavaScript (CommonJS) | Server and browser application code | `server.js`, `config.js`, `lib/`, `routes/`, `public/js/app.js` |
| Node.js | Runtime | Runs `server.js` |
| Express `^4.17.1` | HTTP server, routing, and static file serving | `server.js`, `routes/*.js` |
| body-parser `^1.19.0` | JSON request-body parsing | `server.js` |
| JSON file storage | Persistent application data | `data/db.json`, accessed through `lib/store.js` |
| HTML5/CSS | Dashboard and invoice markup/styling | `public/index.html`, `public/css/style.css`, `lib/invoice.js` |
| XMLHttpRequest | Frontend API calls | `public/js/app.js` |
| Mermaid | Optional diagrams in this README | Documentation only; not an application dependency |

There is no package-lock file, yarn lockfile, container configuration, frontend build system, or external service integration in the repository.

## Project Architecture

The application is a single Express process. Express serves the static dashboard and mounts all JSON API routers under `/api`. Each request reads the JSON store, applies business rules in `lib/`, and writes the store again when state changes.

```mermaid
flowchart TD
    Browser[Browser dashboard\npublic/index.html + app.js] -->|GET/POST HTTP| Express[Express app\nserver.js]
    Express --> Static[Static files\npublic/]
    Express --> Routes[API routers\nroutes/]
    Routes --> Services[Domain services\nlib/]
    Services --> Config[config.js\nshop, tax, coupons, limits]
    Services --> Store[lib/store.js]
    Store --> JSON[(data/db.json)]
    Express --> Invoice[Printable invoice route]
    Invoice --> InvoiceService[lib/invoice.js]
```

### Responsibilities

- `server.js` creates the Express app, parses JSON, serves `public/`, mounts API routers, and exposes the printable invoice route.
- `routes/` translates HTTP requests into service calls and selects status codes and response shapes.
- `lib/` contains business rules for storage, orders, inventory, pricing, coupons, taxes, ledgers, dates, reports, and invoices.
- `config.js` contains the port fallback and all static shop, tax, inventory, coupon, and admin-key settings.
- `data/db.json` is the complete mutable application state.
- `public/` is a no-build frontend. `app.js` loads data from the APIs and updates the POS, order, Khata, and audit views.

There is no separate controller/model layer or ORM. Route modules act as the HTTP/controller layer, domain modules act as services, and the JSON object loaded by `store.js` acts as the data model.

## Folder Structure

```text
.
├── config.js                 # Port and static business configuration
├── data/
│   └── db.json               # Seed data and runtime persistence
├── lib/
│   ├── coupons.js            # Coupon normalization, validation, discounts
│   ├── dates.js              # DD/MM/YYYY and date-filter helpers
│   ├── inventory.js           # Stock lookup, checks, deductions, summaries
│   ├── invoice.js             # HTML invoice calculation and rendering
│   ├── ledger.js              # Customer Khata balances and settlements
│   ├── orders.js              # Order creation, lookup, filtering, cancellation
│   ├── pricing.js             # Subtotals, proportional discounts, GST totals
│   ├── reports.js             # Dashboard and GST reconciliation reports
│   ├── store.js               # Read/write/normalize db.json and audit entries
│   └── tax.js                 # HSN GST lookup and CGST/SGST split
├── public/
│   ├── css/style.css          # Dashboard styles
│   ├── index.html             # POS dashboard markup
│   └── js/app.js              # Browser state, rendering, and API calls
├── routes/
│   ├── customers.js           # Customer listing and Khata settlement routes
│   ├── orders.js              # Order listing, creation, lookup, cancellation
│   ├── products.js            # Product and active-coupon routes
│   └── reports.js             # Dashboard, pricing preview, reports, export
├── package.json               # npm metadata, scripts, and dependencies
├── server.js                 # Application entry point
└── README.md                 # Developer documentation
```

Files with the suffix `:Zone.Identifier` are present as filesystem metadata sidecars in this checkout. They are not imported by the application and are omitted from the functional structure above.

## Application Workflow

### Browser startup

1. Run `server.js` and open the root URL.
2. Express serves `public/index.html` and its CSS/JavaScript.
3. `public/js/app.js` immediately requests products, customers, dashboard data, and GST reconciliation data.
4. The frontend renders the four dashboard areas: New Order, Order History, Khata, and Inventory/GST Audit.

### Placing an order

```mermaid
sequenceDiagram
    participant UI as Browser POS
    participant R as routes/orders.js
    participant I as inventory.js
    participant P as pricing.js
    participant L as ledger.js
    participant O as orders.js
    participant S as store.js
    participant DB as data/db.json

    UI->>R: POST /api/orders
    R->>I: Resolve products and check sellable stock
    R->>P: Validate coupon and compute subtotal, discount, GST, total
    opt paymentMode = khata
        R->>L: Check credit limit and charge customer
    end
    R->>I: Deduct ordered quantities from stock
    R->>O: Create order and assign nextOrderId
    R->>S: Append audit entry and write state
    S->>DB: Synchronous JSON write
    R-->>UI: 201 order JSON
```

The order route stores the product snapshot in each line item. GST for the order is resolved by HSN in `lib/tax.js`; configured HSN rates are 5%, 12%, and 18%, with an 18% fallback. Coupons are applied to the cart subtotal and the discount is apportioned proportionally across lines before tax.

### Cancelling an order or settling Khata

- `POST /api/orders/:id/cancel` marks the order cancelled, releases inventory through `inventory.release`, and reverses the Khata debit when the order was credit-billed.
- `POST /api/customers/:id/settle` increases the customer’s settled amount, recalculates the balance, creates a settlement record, appends an audit entry, and writes `db.json`.

## Prerequisites

- Node.js and npm installed locally. The repository does not pin or document an exact Node.js version.
- A writable checkout of the repository. The running process must be able to write `data/db.json`.
- No separate database, cache, message broker, or third-party API account is required for the current implementation.

## Installation and Setup

The repository’s remote clone URL is not included in the checkout, so use the project’s supplied Git URL if one is available to you:

```bash
git clone <repository-url>
cd ShopLedger-main_pro
```

Install the two declared runtime dependencies:

```bash
npm install
```

There are no migrations or schema commands. The checked-in `data/db.json` is used as the initial dataset. Before experimenting with write endpoints, make a backup of that file if you need to preserve the seed state:

```bash
cp data/db.json data/db.json.backup
```

No `.env` file is required. The application reads only `PORT`; all other settings currently come from `config.js`.

## Environment Variables

| Variable | Description | Required | Example |
|---|---|---:|---|
| `PORT` | HTTP port used by `server.js`; defaults to `3000` when unset | No | `PORT=3000` |

The admin export credential is not an environment variable. It is currently a hardcoded `adminKey` in `config.js`; do not copy that value into new documentation or use this arrangement for a production deployment.

## Running the Application

Start the server with the package script:

```bash
npm start
```

Or run the entry point directly:

```bash
node server.js
```

With the default port, open [http://localhost:3000](http://localhost:3000). With a custom port:

```bash
PORT=8080 npm start
```

The server prints `ShopLedger listening on http://localhost:<port>` when it starts. A simple verification request is:

```bash
curl http://localhost:3000/api/products
```

The response should be a JSON array of products. The root URL should return the dashboard HTML.

## API Documentation

The API base URL is `http://localhost:3000/api` when using the default port. The API has no general authentication or authorization middleware. Only the export endpoint checks a query-string key.

### Products and coupons

#### `GET /api/products`

Returns product catalog rows including `id`, `sku`, `name`, `category`, `unit`, `hsn`, `gstPercent`, `price`, `stock`, `reserved`, `sellable`, and `reorderLevel`.

Optional query parameters:

- `category`: exact case-insensitive category, or omit it for all categories.
- `search`: case-insensitive search over product name, SKU, and HSN.

Examples:

```bash
curl 'http://localhost:3000/api/products?category=Oils%20%26%20Spices&search=oil'
curl http://localhost:3000/api/coupons
```

`GET /api/coupons` returns active coupon definitions. The configured active codes are `SAVE10`, `FLAT50`, `WELCOME`, and `WHOLESALE15`; `DIWALI20` is configured inactive.

### Pricing

#### `POST /api/pricing/preview`

Calculates a cart preview without changing data. The route resolves item IDs against the product store and ignores unknown products or quantities that are not greater than zero.

Request:

```json
{
  "items": [{"id": 1, "qty": 2}],
  "coupon": "SAVE10"
}
```

Response shape:

```json
{
  "totals": {
    "subtotal": 1280,
    "discount": 128,
    "taxable": 1152,
    "tax": 57.6,
    "cgst": 28.8,
    "sgst": 28.8,
    "total": 1209.6,
    "lines": []
  },
  "couponStatus": {"valid": true, "code": "SAVE10", "discount": 128}
}
```

The `lines` array contains the actual line breakdown; it is shown empty above only to keep the example compact.

### Orders

#### `GET /api/orders`

Returns orders newest-first. Optional query parameters are `status`, `search`, `from`, and `to`. `status` defaults to `all`; `search` matches order ID, customer, or coupon. Date filters accept `YYYY-MM-DD` from the HTML date inputs or `DD/MM/YYYY` as stored in the file.

#### `GET /api/orders/:id`

Returns one order, or `404` with `{ "error": "Order not found" }`.

#### `POST /api/orders`

Creates an order and returns `201` with the persisted order. Required request data is a non-empty `items` array. Each item needs a product `id` and `qty`; `customerId`, `customer`, `paymentMode`, `status`, and `coupon` are optional.

```json
{
  "items": [{"id": 1, "qty": 1}],
  "customerId": null,
  "customer": "Walk-in Customer",
  "paymentMode": "cash",
  "status": "completed",
  "coupon": ""
}
```

`paymentMode` defaults to `cash`. For `khata`, `customerId` must refer to a registered customer and the projected balance must remain within that customer’s credit limit. The route returns `400` for invalid input/coupon/customer requirements and `409` for insufficient stock or a credit-limit failure.

#### `POST /api/orders/:id/cancel`

Cancels an existing order, releases its item quantities, and reverses its Khata debit if applicable. The optional body is `{ "reason": "Customer changed the order" }`. Returns the updated order, `400` for a missing/already-cancelled order, or `404`-like failure as a JSON `400` from the route’s current implementation.

### Customers and Khata

#### `GET /api/customers`

Returns `{ "customers": [...], "settlements": [...] }`, where settlements are limited to the first 25 stored entries. Customer rows include the calculated balance.

#### `POST /api/customers/:id/settle`

Records a positive settlement amount. The body accepts `amount`, `mode` (default `upi`), and `note` (default empty string):

```json
{"amount": 500, "mode": "upi", "note": "Part payment"}
```

Returns `201` with `{ ok, settlement, customer }`, or `400` for an unknown customer or non-positive amount.

### Reports and export

#### `GET /api/reports/dashboard`

Returns configured shop details, dashboard summary metrics, and the latest 12 audit records.

#### `GET /api/reports/gst-reconciliation`

Compares active orders against `lib/invoice.js` calculations and returns `totalChecked`, `mismatchCount`, `totalDelta`, and detailed `rows`.

#### `GET /api/admin/export?key=...`

Returns the complete JSON store when the query-string `key` exactly matches `config.adminKey`; otherwise it returns `403`. This is a simple shared-key check, not a full authentication mechanism, and the key is currently hardcoded.

### Printable invoice

#### `GET /orders/:id/invoice`

This is an HTML route outside the `/api` namespace. It renders a printable tax invoice for the order and returns plain-text `404 Order not found` when the order does not exist. The invoice includes shop details, order metadata, line items, GST, coupon discount, totals, and a browser print button.

## Database and Data Flow

`data/db.json` contains these top-level collections/counters:

- `nextOrderId` and `nextSettlementId`: counters incremented by the order and settlement services.
- `products`: catalog and inventory records. `stock` is physical stock; `reserved` is held stock; `sellable` is calculated as `max(0, stock - reserved)`.
- `customers`: customer identity, credit limit, opening balance, billed amount, settled amount, and balance.
- `orders`: persisted order snapshots and totals.
- `settlements`: customer payment records.
- `auditLog`: newest-first audit records, capped at 100 entries by `store.appendAudit`.

`lib/store.js` reads and parses the whole file for each request and synchronously rewrites the whole file for mutations. `ensureStructure` supplies missing arrays/counters, but it does not perform schema validation or migrations. There is no transaction or file-locking mechanism; simultaneous writes can overwrite each other.

One important implementation detail is that order pricing and printable invoice pricing are separate calculations. `lib/pricing.js` uses HSN slabs, proportional coupon allocation, and post-discount tax. `lib/invoice.js` currently falls back to the configured default rate unless an order line has `gstRate`, and applies its coupon calculation independently. `lib/reports.js` exposes any difference as a reconciliation mismatch, and the invoice page displays a warning when totals differ.

## Testing

The package declares this script:

```bash
npm test
```

However, it is intentionally a placeholder that prints `Error: no test specified` and exits with status 1. No test files, test framework, lint configuration, formatter configuration, or static-analysis configuration are present in the repository.

Useful available checks are:

```bash
node --check server.js
for f in config.js lib/*.js routes/*.js public/js/app.js; do node --check "$f"; done
```

For endpoint smoke testing, start the server and use the `curl` examples above. Use a backup of `data/db.json` before testing mutating endpoints.

## Troubleshooting

### `Cannot find module 'express'` or `body-parser`

Run `npm install` from the project root. Dependencies are declared in `package.json`, but this checkout does not include `node_modules` or a lockfile.

### Port already in use

Choose another port and pass it through `PORT`:

```bash
PORT=8080 npm start
```

### The application cannot save orders or settlements

The process needs write permission for `data/db.json`. Check the file permissions and confirm the process is running from a checkout whose `data/` directory is writable.

### The dashboard shows no data or API JSON parsing fails

Confirm that `data/db.json` is valid JSON and that the server is running. The store reads the file on every request, so malformed JSON causes requests using the store to fail.

### An order is rejected as out of stock

The server uses `stock - reserved` as sellable quantity and rejects an item when its requested quantity is greater than or equal to sellable stock. This means the current implementation deliberately requires at least one unit to remain sellable; verify this behavior before changing inventory rules.

### Invoice totals do not match order totals

This is an explicitly surfaced behavior, not a frontend rendering issue. Compare `lib/pricing.js` with `lib/invoice.js`; they currently use different GST/coupon calculation paths. Use `/api/reports/gst-reconciliation` to inspect the affected orders.

### Data changed during local testing

Orders, cancellations, settlements, audit entries, counters, and stock changes are written directly to `data/db.json`. Restore your backup or re-copy a known-good dataset deliberately; there is no reset command implemented.

## Development Guidelines

When adding a feature, keep the existing separation of concerns:

- Add or change an HTTP endpoint in the relevant file under `routes/`.
- Put reusable business rules in `lib/` rather than embedding them in route handlers or browser code.
- Use `lib/store.js` for reads/writes and preserve the existing top-level JSON structure unless a deliberate data migration is added.
- Add product, customer, order, settlement, or audit seed records only in `data/db.json` when changing the local sample dataset.
- Update `public/index.html` for markup, `public/js/app.js` for browser behavior/API calls, and `public/css/style.css` for styling.
- Keep date values compatible with the application’s `DD/MM/YYYY` storage format and use `lib/dates.js` for conversions.
- Reuse `lib/pricing.js` and `lib/tax.js` for order totals. If invoice behavior changes, update `lib/invoice.js` and verify the reconciliation report as well.
- There is no documented branch or pull-request policy in the repository. Follow the team’s external Git workflow and include manual API/UI verification because automated tests are not currently available.

Before opening a change, at minimum run the syntax checks, start the server, exercise the affected GET/POST route, and inspect the resulting JSON or browser view. Avoid committing real credentials or changing the hardcoded admin-key design without treating that as a security/configuration change.

## Future Improvements

The following are clearly suggested by the current codebase, but are not implemented:

- Replace JSON-file persistence with a transactional database and add migrations.
- Move the admin key to environment-backed secret configuration and add real authentication/authorization.
- Unify order and invoice GST/coupon calculations to remove reconciliation drift.
- Add automated unit/API tests, a lockfile, linting, and formatting configuration.
- Add safe backups/concurrency handling for data writes.
- Finish PDF invoice generation if a PDF output is required; the commented route in `server.js` is not implemented.

