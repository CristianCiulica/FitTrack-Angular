import { TestBed } from '@angular/core/testing';
import { Auth } from '@angular/fire/auth';
import { HttpErrorResponse } from '@angular/common/http';
import { NEVER, of, throwError } from 'rxjs';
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
    delete: vi.fn((_path:string) => of({})),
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
  Reflect.deleteProperty(navigator, 'vibrate');
  vi.restoreAllMocks();
  eraseAccountStorage(uid);
});
it('restores a queued portion exactly once after reconnecting', async () => {
  const vibrate = vi.fn();
  Object.defineProperty(navigator, 'vibrate', {value: vibrate, configurable: true});
  const { diary, api } = await fixture();
  expect(vibrate).toHaveBeenCalledExactlyOnceWith(24);
  const entry = diary.pending()[0];
  window.dispatchEvent(new Event('online'));
  await vi.waitFor(() => expect(diary.loaded()).toBe(true));
  expect(diary.records()).toEqual([entry]);
  expect(diary.pending()).toEqual([]);
  expect(diary.offline()).toBe(false);
  await diary.load(diary.today);
  expect(api.put).toHaveBeenCalledOnce();
  expect(vibrate).toHaveBeenCalledTimes(1);
});

it('does not vibrate for an entry that adds no calories', async () => {
  const { diary } = await fixture();
  const vibrate = vi.fn();
  Object.defineProperty(navigator, 'vibrate', {value: vibrate, configurable: true});
  diary.chooseFood({...food,name:'Water',values:{...food.values,kcal:0}}, 100, true);
  await diary.saveEntry();
  expect(vibrate).not.toHaveBeenCalled();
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

it.each([null, 0])('asks for kcal and grams when scanned calories are %s', async kcal => {
  const { diary, api } = await fixture();
  await diary.load(diary.today);
  api.put.mockClear();
  const barcode = '5901234123457';
  Object.assign(api, { getOnce: () => of({foods: kcal === null ? [] : [{ ...food, values: {...food.values, kcal} }]}) });
  await diary.search(barcode);
  expect(diary.labelOnly()).toBe(true);
  expect(diary.labelReason()).toBe(kcal === null ? 'Food not found.' : 'Calories unavailable.');
  expect(diary.pane()).toBe('portion');
  expect(diary.amount).toBeNull();
  expect(diary.food().barcode).toBe(barcode);
  diary.setNutrient('kcal', 240);
  diary.amount = 75;
  expect(diary.portionEnergy({food:diary.food(),amount:diary.amount})).toBe(180);
  await diary.saveEntry();
  expect(api.put).toHaveBeenCalled();
});

it('switches the camera torch and clears its state on close', async () => {
  const { diary } = await fixture();
  const applyConstraints = vi.fn().mockResolvedValue(undefined);
  diary.torchTrack.set({applyConstraints} as unknown as MediaStreamTrack);
  await diary.toggleTorch();
  expect(applyConstraints).toHaveBeenCalledWith({advanced:[{torch:true}]});
  expect(diary.torchOn()).toBe(true);
  diary.stopCamera();
  expect(diary.torchOn()).toBe(false);
  expect(diary.torchTrack()).toBeNull();
});

it('opens a local diary during a stalled API request and syncs a scanned portion once', async () => {
  const { diary, api } = await fixture();
  await diary.load(diary.today);
  api.put.mockClear();
  vi.useFakeTimers();
  try {
    api.get.mockReturnValueOnce(NEVER);
    const loading = diary.load(diary.today);
    await vi.advanceTimersByTimeAsync(5001);
    await loading;
    expect(diary.loaded()).toBe(true);
    expect(diary.offline()).toBe(true);
    await diary.search('5901234123457');
    diary.setNutrient('kcal', 240);
    diary.amount = 75;
    await diary.saveEntry();
    expect(api.put).not.toHaveBeenCalled();
    expect(diary.pending()).toHaveLength(1);
    const entry = diary.pending()[0];
    await diary.load(diary.today);
    await diary.load(diary.today);
    expect(api.put).toHaveBeenCalledTimes(1);
    expect(api.put).toHaveBeenCalledWith('/nutrition', [entry]);
    expect(diary.pending()).toHaveLength(0);
  } finally { vi.useRealTimers(); }
});

it('keeps accepted portions visible if the following diary request fails', async () => {
  const { diary, api } = await fixture();
  const entry = diary.pending()[0];
  api.get.mockReturnValueOnce(throwError(() => new HttpErrorResponse({status: 503})));
  await diary.load(diary.today);
  expect(diary.offline()).toBe(true);
  expect(diary.records()).toContainEqual(entry);
  expect(diary.pending()).toHaveLength(0);
  await diary.load(diary.today);
  expect(api.put).toHaveBeenCalledOnce();
});

it('copies a day with fresh IDs and keeps each food in its original meal', async () => {
  const { diary, api } = await fixture();
  await diary.load(diary.today);
  diary.copiedDate = '2020-01-02';
  diary.copiedMeal = 'day';
  const records = ['breakfast', 'dinner'].map((meal, i) => ({
    kind: 'entry', date: diary.copiedDate, food, amount: 100 + i, meal, id: String(i),
  }));
  Object.assign(api, { getOnce: () => of({ records }) });
  await diary.copyMeal();
  const saved = api.put.mock.calls.at(-1)![1];
  expect(saved).toMatchObject(records.map(({ meal, amount }) => ({ meal, amount, date: diary.today })));
  expect(new Set(saved.map(row => row.id)).size).toBe(2);
  expect(saved.some(row => ['0', '1'].includes(row.id))).toBe(false);
});

it('logs a corrected photo meal once with all macros in the selected meal and day', async () => {
  const {diary, api} = await fixture();
  await diary.load(diary.today);
  api.put.mockClear();
  diary.photoEnabled.set(true);
  diary.activeMeal.set('lunch');
  const before = diary.totals().values;
  const items = [
    {id:crypto.randomUUID(),amount:150,food:{...food,values:{kcal:130,protein:3,carbs:28,fat:1}}},
    {id:crypto.randomUUID(),amount:100,food:{...food,name:'Chicken',values:{kcal:165,protein:31,carbs:0,fat:4}}},
  ];
  await Promise.all([diary.savePlate(items), diary.savePlate(items)]);
  expect(api.put).toHaveBeenCalledOnce();
  expect(diary.entriesFor(diary.today,'lunch').map(e=>e.id).sort()).toEqual(items.map(i=>i.id).sort());
  expect(diary.totals().values).toEqual({kcal:before.kcal+360,protein:before.protein+35.5,
    carbs:before.carbs+42,fat:before.fat+5.5});
});

it('fills the saved food heart without moving the editor or adding a status row', async () => {
  const {diary} = await fixture();
  expect(diary.savedFavorite()).toBeUndefined();
  await diary.favorite();
  expect(diary.savedFavorite()?.name).toBe(food.name);
  expect(diary.editorError()).toBe('');
  expect(diary.close).toHaveBeenCalledTimes(1); // only the fixture's initial diary entry
  await diary.favorite();
  expect(diary.savedFavorite()).toBeUndefined();
  expect(diary.library()).toHaveLength(0);
  expect(diary.close).toHaveBeenCalledTimes(1);
  await diary.favorite();
  expect(diary.library()).toHaveLength(1);
  diary.chooseFood({...food,name:'Beans'},100,true);
  expect(diary.savedFavorite()).toBeUndefined();
});

it('toggles a barcode favorite without disabling diary actions or saving it again on log', async () => {
  const {diary, api} = await fixture();
  await diary.load(diary.today);
  diary.chooseFood({...food, barcode:'3017620422003'}, 100, true);
  const saving = diary.favorite();
  expect(diary.busy()).toBe(false);
  expect(diary.favoritePending()).toBe(true);
  await saving;
  const id = diary.savedFavorite()!.id;
  await diary.favorite();
  expect(api.delete).toHaveBeenCalledWith('/nutrition/' + id);
  expect(diary.savedFavorite()).toBeUndefined();
  await diary.saveEntry();
  expect(api.put.mock.calls.at(-1)![1].map(row => row.kind)).toEqual(['entry']);
});

it('keeps the heart filled if removing a favorite fails', async () => {
  const {diary, api} = await fixture();
  await diary.favorite();
  api.delete.mockReturnValueOnce(throwError(() => new Error('offline')));
  await diary.favorite();
  expect(diary.savedFavorite()?.name).toBe(food.name);
  expect(diary.favoritePending()).toBe(false);
  expect(diary.editorError()).toContain('try again');
});
