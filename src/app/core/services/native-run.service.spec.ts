import { mergeNativeRoute, NativeRunSnapshot } from './native-run.service';

const points: [number, number][] = [
  [44, 25],
  [44.1, 25.1],
];
const cursor = { version: 'active', points };
function snapshot(route: [number, number][], version = 'active'): NativeRunSnapshot {
  return {
    active: true,
    routeVersion: version,
    routeOffset: 2,
    session: {
      userId: 'test',
      mode: 'running',
      startedAt: '2026-01-01T10:00:00Z',
      endedAt: '2026-01-01T10:00:10Z',
      durationSeconds: 10,
      distanceMeters: 10,
      steps: 8,
      averageSpeedKmh: 3.6,
      calories: 0.6,
      route,
    },
  };
}
it('joins native GPS increments without mutating earlier snapshots', () => {
  const update = mergeNativeRoute('test', snapshot([[44.2, 25.2]]), cursor);
  expect(update.session?.route).toEqual([...points, [44.2, 25.2]]);
  expect(points).toHaveLength(2);
  expect(mergeNativeRoute('test', snapshot([]), cursor).session?.route).toBe(points);
});
it('accepts a complete replacement after compaction and rejects stale or cross-owner deltas', () => {
  const full = { ...snapshot([[44, 25]], 'compacted'), routeOffset: undefined };
  expect(mergeNativeRoute('test', full, cursor)).toBe(full);
  expect(() => mergeNativeRoute('test', snapshot([], 'other'), cursor)).toThrow();
  expect(() => mergeNativeRoute('other', snapshot([]), cursor)).toThrow();
  expect(() => mergeNativeRoute('test', snapshot([]), { version: 'active', points: [] })).toThrow();
});
