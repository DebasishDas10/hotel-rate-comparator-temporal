import { ApplicationFailure, isCancellation, proxyActivities } from '@temporalio/workflow';
import type * as activities from './activities';
import type { Hotel, SearchInput, SearchResult } from './types';

// 5s budget per supplier (including retries); slower ones are timed out.
const { fetchSupplierA, fetchSupplierB } = proxyActivities<typeof activities>({
  startToCloseTimeout: '5s',
  scheduleToCloseTimeout: '5s',
  retry: { initialInterval: '500ms', backoffCoefficient: 2, maximumAttempts: 3 },
});

export async function searchHotelsWorkflow(input: SearchInput): Promise<SearchResult> {
  const [a, b] = await Promise.allSettled([fetchSupplierA(input), fetchSupplierB(input)]);

  // User cancelled the request
  if ([a, b].some((r) => r.status === 'rejected' && isCancellation(r.reason))) {
    return { status: 'cancelled' };
  }
  if (a.status === 'rejected' && b.status === 'rejected') {
    throw ApplicationFailure.nonRetryable('Both suppliers failed', 'ALL_SUPPLIERS_FAILED');
  }

  // Supplier A is listed first, so with equal prices A wins (strict < below).
  const candidates: (Hotel & { supplier: 'A' | 'B' })[] = [];
  if (a.status === 'fulfilled') a.value.forEach((h) => candidates.push({ ...h, supplier: 'A' }));
  if (b.status === 'fulfilled') b.value.forEach((h) => candidates.push({ ...h, supplier: 'B' }));

  let best: (typeof candidates)[number] | undefined;
  for (const c of candidates) if (!best || c.price < best.price) best = c;

  if (!best) return { status: 'no_hotels', message: 'No hotels found' };
  return { status: 'ok', hotel: best };
}
