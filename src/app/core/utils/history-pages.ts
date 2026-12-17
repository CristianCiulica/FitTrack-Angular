import { defer, EMPTY, expand, Observable, reduce } from 'rxjs';

type Page<T, K extends string> = Record<K, T[]> & { nextCursor?: string | null };

// Charts and records need a consistent full history. Never replace the cache with a partial read.
export function readHistory<T, K extends string>(
  key: K,
  read: (params: Record<string, string>) => Observable<Page<T, K>>,
): Observable<Record<K, T[]>> {
  return defer(() => {
    const cursors = new Set<string>();
    const fetch = (cursor?: string) => read({ limit: '100', ...(cursor ? { cursor } : {}) });
    return fetch().pipe(
      expand(({ nextCursor }) => {
        if (!nextCursor) return EMPTY;
        if (cursors.has(nextCursor)) throw new Error('Repeated history cursor');
        cursors.add(nextCursor);
        return fetch(nextCursor);
      }, 1),
      reduce(
        (result, page) => {
          result[key].push(...page[key]);
          return result;
        },
        { [key]: [] as T[] } as Record<K, T[]>,
      ),
    );
  });
}
