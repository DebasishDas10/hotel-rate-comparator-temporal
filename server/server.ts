import express from 'express';
import { randomUUID } from 'node:crypto';
import { Client, Connection, WorkflowFailedError } from '@temporalio/client';
import { ApplicationFailure, TimeoutFailure } from '@temporalio/common';
import type { searchHotelsWorkflow } from './workflows';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const flakyCount = new Map<string, number>();

function fakeHotels(supplier: 'A' | 'B', city: string) {
  const seed = [...city.toLowerCase()].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 0);
  return ['Grand Plaza', 'Riverside Inn'].map((n, i) => ({
    hotelId: `${supplier}-${i + 1}`,
    name: `${n} ${city}`,
    price: 100 + ((seed + i * 37 + (supplier === 'A' ? 11 : 29)) % 100),
  }));
}

async function main() {
  const client = new Client({ connection: await Connection.connect({ address: process.env.TEMPORAL_ADDRESS ?? 'localhost:7233' }) });
  const app = express();
  app.use(express.json());

  // ---- Mock suppliers: ?mode=ok|slow|timeout|empty|error|flaky ----
  for (const s of ['A', 'B'] as const) {
    app.get(`/supplier${s}/hotels`, async (req, res) => {
      const city = String(req.query.city ?? '');
      const mode = String(req.query.mode ?? 'ok');
      if (mode === 'timeout') return void (await sleep(60_000), res.destroyed || res.status(504).end());
      if (mode === 'slow') await sleep(7000);
      else await sleep(200);
      if (mode === 'error') return void res.status(500).json({ error: 'supplier error' });
      if (mode === 'empty') return void res.json({ hotels: [] });
      if (mode === 'flaky') {
        const key = `${s}|${city}|${req.query.checkIn}`;
        const n = (flakyCount.get(key) ?? 0) + 1;
        flakyCount.set(key, n);
        if (n <= 2) return void res.status(503).json({ error: 'temporary failure' });
      }
      if (!res.destroyed) res.json({ hotels: fakeHotels(s, city) });
    });
  }

  // ---- Search API ----
  app.post('/api/search-hotels', async (req, res) => {
    const { city, checkIn, checkOut, requestId, simulate } = req.body ?? {};
    if (!city?.trim() || !checkIn || !checkOut || isNaN(Date.parse(checkIn)) || isNaN(Date.parse(checkOut))) {
      return void res.status(400).json({ error: 'City, check-in and check-out are required.' });
    }
    if (checkOut <= checkIn) return void res.status(400).json({ error: 'Check-out must be after check-in.' });

    const id = typeof requestId === 'string' && /^[\w-]{8,64}$/.test(requestId) ? requestId : randomUUID();
    const handle = await client.workflow.start<typeof searchHotelsWorkflow>('searchHotelsWorkflow', {
      taskQueue: 'hotel-search',
      workflowId: `search-${id}`,
      args: [{ city: city.trim(), checkIn, checkOut, simulate }],
      workflowExecutionTimeout: '30s',
    });
    res.on('close', () => { if (!res.writableFinished) handle.cancel().catch(() => undefined); });

    try {
      res.json(await handle.result());
    } catch (err) {
      const cause = err instanceof WorkflowFailedError ? err.cause : undefined;
      if (cause instanceof ApplicationFailure) return void res.status(502).json({ error: 'Both suppliers failed. Please try again.' });
      if (cause instanceof TimeoutFailure) return void res.status(504).json({ error: 'Search timed out. Is the worker running?' });
      console.error(err);
      res.status(500).json({ error: 'Unexpected server error.' });
    }
  });

  app.post('/api/search-hotels/:id/cancel', async (req, res) => {
    try {
      await client.workflow.getHandle(`search-${req.params.id}`).cancel();
      res.status(202).json({ ok: true });
    } catch {
      res.status(404).json({ error: 'Search not found.' });
    }
  });

  app.listen(4000, () => console.log('API + mock suppliers on http://localhost:4000'));
}
main().catch((e) => { console.error(e); process.exit(1); });
