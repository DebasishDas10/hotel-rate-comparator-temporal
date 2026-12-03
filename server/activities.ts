import { Context } from '@temporalio/activity';
import type { Hotel, SearchInput } from './types';

async function callSupplier(supplier: 'A' | 'B', input: SearchInput): Promise<Hotel[]> {
  const ctx = Context.current();
  const hb = setInterval(() => ctx.heartbeat(), 1000); // lets cancellation reach us
  try {
    const url = new URL(`/supplier${supplier}/hotels`, process.env.SUPPLIER_BASE_URL ?? 'http://localhost:4000');
    url.searchParams.set('city', input.city);
    url.searchParams.set('checkIn', input.checkIn);
    url.searchParams.set('checkOut', input.checkOut);
    const mode = input.simulate?.[supplier];
    if (mode) url.searchParams.set('mode', mode);

    const res = await fetch(url, { signal: ctx.cancellationSignal });
    if (!res.ok) throw new Error(`Supplier ${supplier} returned HTTP ${res.status}`);
    const body = (await res.json()) as { hotels?: Hotel[] };
    return body.hotels ?? [];
  } finally {
    clearInterval(hb);
  }
}

export const fetchSupplierA = (i: SearchInput) => callSupplier('A', i);
export const fetchSupplierB = (i: SearchInput) => callSupplier('B', i);
