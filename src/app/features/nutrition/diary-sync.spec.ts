import { TestBed } from '@angular/core/testing';
import { Auth } from '@angular/fire/auth';
import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { ApiService } from '../../core/services/api.service';
import { ProfileService } from '../../core/services/profile.service';
import { WeightService } from '../../core/services/weight.service';
import { NutritionRecord } from '../../core/models/nutrition.model';
import { eraseAccountStorage } from '../../core/utils/account-storage';
import { NutritionComponent } from './nutrition.component';
import { DiaryCache } from './diary-cache';

const uid = 'sync-test';
const food = {
  name: 'Rice',
  values: { kcal: 130, fat: null, carbs: null, protein: null },
  basis: 'g',
  origin: 'manual',
} as const;

async function fixture() {
  let records: NutritionRecord[] = [];
  const auth = { currentUser: { uid } };
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  const api = {
    get: vi.fn(() => of({ records })),
    put: vi.fn((_path: string, rows: NutritionRecord[]) => {
      records = rows;
      return of({ records });
    }),
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: Auth, useValue: auth },
      { provide: ApiService, useValue: api },
      { provide: WeightService, useValue: {} },
      { provide: ProfileService, useValue: { load: () => of({}) } },
    ],
  });
  const diary = TestBed.runInInjectionContext(() => new NutritionComponent());
  vi.spyOn(diary, 'close').mockImplementation(() => {});
  diary.chooseFood(food, 100, true);
  await diary.saveEntry();
  expect(diary.pending()).toHaveLength(1);
  expect(api.put).not.toHaveBeenCalled();
  online.mockReturnValue(true);
  return { diary, auth, api };
}
afterEach(() => {
  TestBed.resetTestingModule();
  vi.restoreAllMocks();
  eraseAccountStorage(uid);
});
it('restores a queued portion exactly once after reconnecting', async () => {
  const { diary, api } = await fixture();
  const entry = diary.pending()[0];
  window.dispatchEvent(new Event('online'));
  await vi.waitFor(() => expect(diary.loaded()).toBe(true));
  expect(diary.records()).toEqual([entry]);
  expect(diary.pending()).toEqual([]);
  expect(diary.offline()).toBe(false);
  await diary.load(diary.today);
  expect(api.put).toHaveBeenCalledOnce();
});
it('keeps new entries on a failed sync and never uploads to a different account', async () => {
  const { diary, api, auth } = await fixture();
  api.put.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 503 })));
  await diary.load(diary.today);
  expect(diary.pending()).toHaveLength(1);
  auth.currentUser = { uid: 'different' };
  await diary.load(diary.today);
  expect(api.put).toHaveBeenCalledOnce();
  expect(new DiaryCache(uid).pending()).toHaveLength(1);
});

it('reuses a manual barcode offline even when a scanner adds a leading zero', async () => {
  const { diary } = await fixture();
  diary.manual('1234 5678 9012');
  expect(diary.amount).toBe(100);
  diary.setFood({basis:'serving'});
  expect(diary.amount).toBe(1);
  diary.setFood({name:'Cereal',basis:'g'});
  diary.setNutrient('kcal', 345);
  const connection = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  await diary.saveEntry();
  expect(diary.pending()).toHaveLength(2);
  const choose = vi.spyOn(diary,'chooseFood').mockImplementation(() => {});
  await diary.search('0123456789012');
  expect(choose).toHaveBeenCalledWith(expect.objectContaining({name:'Cereal',barcode:'123456789012'}));
  connection.mockRestore();
});
