import { vi } from 'vitest';
import { eraseAccountStorage } from '../../core/utils/account-storage';
import { FoodEntry } from '../../core/models/nutrition.model';
import { DiaryCache, mergeDiary } from './diary-cache';

const row: FoodEntry = {
  id: 'abc',
  date: '2025-01-03',
  meal: 'lunch',
  kind: 'entry',
  amount: 50,
  food: {
    name: 'Rice',
    basis: 'g',
    origin: 'manual',
    values: { kcal: 100, protein: null, carbs: null, fat: null },
  },
};
const cache = new DiaryCache('diary-test');
afterEach(() => {
  vi.restoreAllMocks();
  eraseAccountStorage('diary-test');
});
it('keeps the most recent window private and clears unsynced rows on erasure', () => {
  cache.save({ from: '2025-01-01', to: '2025-01-05', records: [row] });
  expect(cache.read(row.date)?.records).toEqual([row]);
  expect(cache.read('2025-02-01')).toBeNull();
  expect(cache.enqueue(row)).toBe(true);
  const other = new DiaryCache('someone');
  expect(other.read(row.date)).toBeNull();
  expect(other.pending()).toEqual([]);
  eraseAccountStorage('diary-test');
  expect(cache.pending()).toEqual([]);
  expect(cache.read(row.date)).toBeNull();
});
it('preserves a newer pending entry on a late response and avoids duplicate portions', () => {
  cache.enqueue(row);
  const newer = { ...row, amount: 75 };
  cache.enqueue(newer);
  cache.acknowledge(row);
  expect(mergeDiary([row], cache.pending())).toEqual([newer]);
  cache.acknowledge(newer);
  expect(cache.pending()).toEqual([]);
});
it('never reports a successful offline save when storage is disabled or the owner is missing', () => {
  expect(new DiaryCache('').enqueue(row)).toBe(false);
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw Error('Quota');
  });
  expect(cache.enqueue(row)).toBe(false);
});
