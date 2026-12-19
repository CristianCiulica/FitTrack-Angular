import type { RequestHandler } from 'express';

// Aggregate only. Never include request URLs, headers, payloads or account IDs.
export function apiMetrics() {
  const empty = () => ({ requests: 0, serverErrors: 0, throttled: 0, aborted: 0, over2s: 0 });
  let counters = empty();
  const observe: RequestHandler = (_req, res, next) => {
    const start = performance.now();
    res.once('close', () => {
      counters.requests++;
      if (!res.writableFinished) counters.aborted++;
      else if (res.statusCode >= 500) counters.serverErrors++;
      else if (res.statusCode === 429) counters.throttled++;
      if (performance.now() - start >= 2000) counters.over2s++;
    });
    next();
  };
  function flush() {
    const snapshot = counters;
    counters = empty();
    return snapshot;
  }
  return { observe, flush };
}
