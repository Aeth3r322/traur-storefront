# TRAUR — mobile storefront demo

This repository is a portfolio demonstration of a mobile clothing storefront built with React, TypeScript, Vite and Tailwind CSS. The interface is in Russian and is designed around a narrow, Telegram-style web view.

## What works

- Catalog filters, product views, size availability and measurements.
- Cart, preorder and restock subscriptions.
- Checkout, order history, delivery-form validation.
- Browser-only admin demonstration for stock, restock events and order statuses.
- Optional local SQLite checkout with transactional stock decrements, server-side validation, idempotent request replay, and race handling.

Product illustrations are original simple SVGs created for this demo, not actual product photos. Catalog metadata, prices, stock and orders are sample data. No payment processor, real fulfillment, notifications or customer account service is connected. Do not enter real personal information. The checkout form exists only to demonstrate the workflow. Telegram SDK compatibility helpers are included, but the standalone demo does not load the live SDK or contact a bot.

## Run locally

Requires Node.js 24+ and npm.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. Browse a product that has stock (e.g. trousers in S), add it to the cart, fill the delivery form using fictional details, submit the test order and view the saved order in the profile. In default mode orders and inventory are stored in this browser's localStorage.

### Optional SQLite mode

Linux/macOS:
```sh
TRAUR_LOCAL_ORDERS=1 npm run dev
```

Windows PowerShell:
```powershell
$env:TRAUR_LOCAL_ORDERS='1'
npm run dev
```

This mode is intentionally restricted to loopback (127.0.0.1). The optional `TRAUR_ORDER_DB` environment variable sets the SQLite path; default is `.local-data/orders.sqlite`. Do not expose the test server publicly: it is not a production authenticated checkout API. The admin controls in browser-only mode are not an authorization mechanism.

## Build and tests

```sh
npm run build
npm test
npm run test:browser
npm run test:static
```

Browser tests use installed Microsoft Edge by default; set `PLAYWRIGHT_CHANNEL=chrome` (Linux/macOS shell or PowerShell equivalent) to launch installed Chrome instead. They exercise order validation, loss of a response after database commit, server restart, idempotent retry, competing orders for the last unit and static browser-only checkout. Tests create temporary SQLite databases and use fictitious records.

The static build (`dist/`) is a browser-only demonstration: SQLite is intentionally unavailable in Vite preview/static hosting. There are no production credentials or live trade/payment integration in this copy.
