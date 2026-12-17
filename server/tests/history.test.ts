import test from 'node:test';
import assert from 'node:assert/strict';
import { historyPage } from '../src/utils/history-page';

test('history cursor breaks same-day ties and requires a bounded limit', () => {
  const page = historyPage({ limit: '1' }, 'date');
  const first = { date: '2026-11-02', _id: '0123456789abcdef01234567' };
  const cursor = page.next([first, {}]);
  assert.equal(page.next([first]), null);
  assert.deepEqual(historyPage({ cursor }, 'date').after, {
    $or: [{ date: { $lt: first.date } }, { date: first.date, _id: { $lt: first._id } }],
  });
  for (const query of [{ limit: 0 }, { limit: 101 }, { cursor: 'broken' }]) {
    assert.throws(() => historyPage(query, 'startedAt'));
  }
});

test('paged runs omit GPS and route retrieval checks the current account', async (t) => {
  const { default: express } = await import('express');
  const { once } = await import('node:events');
  const { RunningSession } = await import('../src/models/running-session.model');
  const { default: router } = await import('../src/routes/running-sessions.routes');
  const row = {
    _id: '0123456789abcdef01234567',
    userId: 'alice',
    route: [[45, 24]],
    startedAt: '2026-03-01',
  };
  t.mock.method(RunningSession, 'find', (query: any) => {
    assert.equal(query.userId, 'alice');
    return {
      select: (fields: string) => {
        assert.equal(fields, '-route');
        return { sort: () => ({ limit: () => ({ lean: async () => [row] }) }) };
      },
    };
  });
  t.mock.method(RunningSession, 'findOne', (query: any) => ({
    select: () => ({
      lean: async () => (query.userId === row.userId && query._id === row._id ? row : null),
    }),
  }));
  const app = express();
  app.use((req: any, _res, next) => {
    req.user = { uid: req.header('x-test-user') || 'alice' };
    next();
  });
  app.use(router);
  const server = app.listen(0, '127.0.0.1');
  t.after(() => {
    server.close();
  });
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + (server.address() as any).port;
  const { sessions } = (await (await fetch(base + '/?limit=10')).json()) as any;
  assert.equal(sessions[0].routeDeferred, true);
  assert.equal('route' in sessions[0], false);
  const url = base + '/' + row._id + '/route';
  assert.deepEqual(await (await fetch(url)).json(), { route: row.route });
  assert.equal((await fetch(url, { headers: { 'x-test-user': 'bob' } })).status, 404);
});

import { routePreview } from '../src/utils/route-preview';
test('list icons are bounded and retain both endpoints without GPS coordinates', () => {
  const shape = routePreview(Array.from({ length: 5000 }, (_, i) => [45 + i / 100000, 24]));
  assert.equal(shape.length, 48);
  assert.deepEqual(shape[0], [24, 42]);
  assert.deepEqual(shape.at(-1), [24, 6]);
  assert.deepEqual(routePreview([[40, 80]]), [[24, 24]]);
  assert.deepEqual(routePreview(), []);
});
