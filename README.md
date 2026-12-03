# Hotel Rate Comparator (Temporal + TypeScript + React)

A React form calls an Express API, which starts a Temporal workflow. The workflow queries two mock suppliers in parallel and returns the cheapest hotel.

## Setup
Requires Node 18+ and the [Temporal CLI](https://docs.temporal.io/cli).

```bash
npm install
npm run temporal    # terminal 1: Temporal dev server (UI at http://localhost:8233)
npm run worker      # terminal 2: Temporal worker
npm run server      # terminal 3: API + mock suppliers on :4000
npm run frontend    # terminal 4: React app on http://localhost:5173
```

## Tests
```bash
npm test
```
Workflow tests use Temporal's time-skipping test server (a binary is downloaded on first run, so internet is needed once).

## How it works
- `POST /api/search-hotels` `{city, checkIn, checkOut}` starts the `searchHotelsWorkflow`.
- Mock suppliers: `GET /supplierA/hotels`, `GET /supplierB/hotels`, with `?mode=ok|slow|timeout|empty|error|flaky`. The UI dropdowns pick the mode for demos.
- Each supplier call is an activity with a 5s limit and 3 attempts with backoff. Slow or failing suppliers are skipped. The cheapest price wins, ties go to Supplier A, and both failing returns an error (HTTP 502). Both returning nothing gives "No hotels found".
- Cancel: the Cancel button (or closing the connection) cancels the workflow.

## Scenario tests (`tests/workflow.test.ts`)
A cheaper, B cheaper, same rate, A fails, both fail, one empty, both empty, supplier >5s, A fails 2x then succeeds, user cancels.

## Assumptions / limitations
- Mock data only; prices are fake and in USD.
- The API waits for the workflow (30s max) instead of polling.
- No auth, caching or styling beyond the basics.
- `simulate` (the demo dropdowns) should be removed in production.
