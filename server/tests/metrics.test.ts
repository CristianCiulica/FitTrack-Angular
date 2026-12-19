import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import type { Request, Response } from 'express';
import { apiMetrics } from '../src/middleware/metrics';

test('production counters exclude raw request data and reset every interval', () => {
  const metrics = apiMetrics();
  for (const statusCode of [200, 429, 503, 0]) {
    const res = Object.assign(new EventEmitter(), { statusCode, writableFinished: !!statusCode });
    metrics.observe({ url: '/private' } as Request, res as Response, () => {});
    res.emit('close');
    res.emit('close');
  }
  assert.deepEqual(metrics.flush(), { requests: 4, serverErrors: 1, throttled: 1, aborted: 1, over2s: 0 });
  assert.equal(metrics.flush().requests, 0);
});
