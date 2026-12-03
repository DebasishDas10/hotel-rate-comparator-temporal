import { randomUUID } from 'node:crypto';
import { Context } from '@temporalio/activity';
import { TestWorkflowEnvironment } from '@temporalio/testing';
import { Worker } from '@temporalio/worker';
import { searchHotelsWorkflow } from '../server/workflows';
import type { Hotel, SearchInput } from '../server/types';

type Fn = (i: SearchInput) => Promise<Hotel[]>;
const input: SearchInput = { city: 'Paris', checkIn: '2026-12-10', checkOut: '2026-12-12' };
const h = (id: string, price: number): Hotel => ({ hotelId: id, name: `Hotel ${id}`, price });
const ok = (...hotels: Hotel[]): Fn => async () => hotels;
const fail: Fn = async () => { throw new Error('supplier down'); };
const hang: Fn = async () => { await Context.current().sleep('60s'); return [h('late', 1)]; };

let env: TestWorkflowEnvironment;
beforeAll(async () => { env = await TestWorkflowEnvironment.createTimeSkipping(); });
afterAll(async () => { await env?.teardown(); });

async function withWorker<T>(a: Fn, b: Fn, fn: (taskQueue: string) => Promise<T>): Promise<T> {
  const taskQueue = `tq-${randomUUID()}`;
  const worker = await Worker.create({
    connection: env.nativeConnection,
    taskQueue,
    workflowsPath: require.resolve('../server/workflows'),
    activities: { fetchSupplierA: a, fetchSupplierB: b },
    shutdownGraceTime: '1s',
  });
  return worker.runUntil(fn(taskQueue));
}
const run = (a: Fn, b: Fn) =>
  withWorker(a, b, (taskQueue) =>
    env.client.workflow.execute(searchHotelsWorkflow, { args: [input], taskQueue, workflowId: `wf-${randomUUID()}` }));

describe('basic scenarios', () => {
  test('Supplier A cheaper -> A', async () => {
    expect(await run(ok(h('a', 90)), ok(h('b', 100)))).toMatchObject({ status: 'ok', hotel: { supplier: 'A', price: 90 } });
  });
  test('Supplier B cheaper -> B', async () => {
    expect(await run(ok(h('a', 120)), ok(h('b', 100)))).toMatchObject({ status: 'ok', hotel: { supplier: 'B' } });
  });
  test('same rate -> A', async () => {
    expect(await run(ok(h('a', 100)), ok(h('b', 100)))).toMatchObject({ hotel: { supplier: 'A' } });
  });
  test('A fails, B succeeds -> B', async () => {
    expect(await run(fail, ok(h('b', 100)))).toMatchObject({ hotel: { supplier: 'B' } });
  });
  test('both fail -> error', async () => {
    await expect(run(fail, fail)).rejects.toThrow();
  });
  test('one empty -> use the other', async () => {
    expect(await run(ok(), ok(h('b', 100)))).toMatchObject({ hotel: { supplier: 'B' } });
  });
  test('both empty -> No hotels found', async () => {
    expect(await run(ok(), ok())).toEqual({ status: 'no_hotels', message: 'No hotels found' });
  });
});

describe('advanced scenarios', () => {
  test('supplier >5s is timed out, proceed with the other', async () => {
    expect(await run(hang, ok(h('b', 100)))).toMatchObject({ status: 'ok', hotel: { supplier: 'B' } });
  });
  test('A fails 2x then succeeds (within retry policy)', async () => {
    const flaky: Fn = async () => {
      if (Context.current().info.attempt < 3) throw new Error('boom');
      return [h('a', 50)];
    };
    expect(await run(flaky, ok(h('b', 100)))).toMatchObject({ hotel: { supplier: 'A', price: 50 } });
  });
  test('user cancels mid-way -> workflow stops gracefully', async () => {
    const result = await withWorker(hang, hang, async (taskQueue) => {
      const handle = await env.client.workflow.start(searchHotelsWorkflow, {
        args: [input], taskQueue, workflowId: `wf-${randomUUID()}`,
      });
      await new Promise((r) => setTimeout(r, 300));
      await handle.cancel();
      return handle.result();
    });
    expect(result).toEqual({ status: 'cancelled' });
  });
});
