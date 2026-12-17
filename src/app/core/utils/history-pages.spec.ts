import { firstValueFrom, of, throwError } from 'rxjs';
import { readHistory } from './history-pages';

describe('activity history refresh', () => {
  it('joins ordered pages without truncating older records', async () => {
    const pages = readHistory<number, 'sessions'>('sessions', params => params['cursor']
      ? of({ sessions: [1] }) : of({ sessions: [3, 2], nextCursor: 'older' }));
    expect(await firstValueFrom(pages)).toEqual({ sessions: [3, 2, 1] });
  });
  it('never emits a truncated cache when the network fails', async () => {
    const pages = readHistory<number, 'sessions'>('sessions', params => params['cursor']
      ? throwError(() => new Error('offline')) : of({ sessions: [3], nextCursor: 'older' }));
    await expect(firstValueFrom(pages)).rejects.toThrow('offline');
  });
  it('stops repeated cursors', async () => {
    const pages = readHistory<number, 'sessions'>('sessions', () => of({ sessions: [3], nextCursor: 'same' }));
    await expect(firstValueFrom(pages)).rejects.toThrow('Repeated history cursor');
  });
});
