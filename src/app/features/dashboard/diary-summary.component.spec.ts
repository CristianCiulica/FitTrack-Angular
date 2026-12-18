import { TestBed } from '@angular/core/testing';
import { Auth } from '@angular/fire/auth';
import { provideRouter } from '@angular/router';
import { Subject, defer } from 'rxjs';
import { vi } from 'vitest';
import { FoodEntry, NutritionRecord } from '../../core/models/nutrition.model';
import { ApiService } from '../../core/services/api.service';
import { ProfileService } from '../../core/services/profile.service';
import { eraseAccountStorage } from '../../core/utils/account-storage';
import { DiaryCache } from '../nutrition/diary-cache';
import { DiarySummaryComponent } from './diary-summary.component';

const uid = 'summary-test';
const date = '2026-02-01';
const row: FoodEntry = {
  id: 'portion',
  kind: 'entry',
  date,
  amount: 150,
  meal: 'lunch',
  food: {
    name: 'Yogurt',
    basis: 'g',
    origin: 'manual',
    values: { kcal: 80, protein: 7, carbs: null, fat: 3 },
  },
};

function setup() {
  const requests: Subject<{ records: NutritionRecord[] }>[] = [];
  const getOnce = vi.fn(() =>
    defer(() => {
      const response = new Subject<{ records: NutritionRecord[] }>();
      requests.push(response);
      return response;
    }),
  );
  const auth = { currentUser: { uid } };
  TestBed.configureTestingModule({
    imports: [DiarySummaryComponent],
    providers: [
      provideRouter([]),
      { provide: Auth, useValue: auth },
      { provide: ApiService, useValue: { getOnce } },
      {
        provide: ProfileService,
        useValue: { profile: () => ({ nutritionCalorieOverride: 2000 }) },
      },
    ],
  });
  const fixture = TestBed.createComponent(DiarySummaryComponent);
  const select = (day: string) => {
    fixture.componentRef.setInput('date', day);
    fixture.detectChanges();
  };
  select(date);
  return { select, getOnce, requests, auth, fixture, component: fixture.componentInstance };
}

afterEach(() => {
  TestBed.resetTestingModule();
  vi.restoreAllMocks();
  vi.useRealTimers();
  eraseAccountStorage(uid);
});

it('cancels the previous day and links to the selected date, showing partial macros', () => {
  const { select, getOnce, requests, fixture, component } = setup();
  expect(getOnce).toHaveBeenCalledWith('/nutrition', {
    params: { from: date, to: date, scope: 'entries' },
    timeout: 8000,
  });
  select('2026-02-02');
  expect(requests[0].observed).toBe(false);
  requests[1].next({ records: [row, { ...row, id: 'other', date: '2026-02-02' }] });
  fixture.detectChanges();
  expect(component.total().values.kcal).toBe(120);
  expect(component.balance()?.amount).toBe(1880);
  expect(fixture.nativeElement.textContent).toContain('Partial totals');
  expect(fixture.nativeElement.querySelector('a').getAttribute('href')).toBe(
    '/nutrition?date=2026-02-02',
  );
});

it('deduplicates offline rows and hides cached data after authorization errors', () => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  const cache = new DiaryCache(uid);
  cache.save({ from: date, to: date, records: [row] });
  cache.enqueue(row);
  const { requests, component, fixture } = setup();
  requests[0].error({ status: 0 });
  expect(component.total().values.kcal).toBe(120);
  expect(component.pending()).toBe(true);
  component.retry();
  fixture.detectChanges();
  requests[1].error({ status: 403 });
  expect(component.entries()).toBeNull();
  expect(component.pending()).toBe(false);
});

it('ignores a late response from a previous user', () => {
  const { auth, requests, component } = setup();
  auth.currentUser.uid = 'other';
  requests[0].next({ records: [row] });
  expect(component.entries()).toBeNull();
});

it('retries a reset once, cancels pending retries on day change and avoids replaying 403', () => {
  vi.useFakeTimers();
  const { requests, component, select } = setup();
  requests[0].error({ status: 0 });
  vi.advanceTimersByTime(2001);
  expect(requests).toHaveLength(2);
  requests[1].error({ status: 0 });
  vi.advanceTimersByTime(2001);
  expect(requests).toHaveLength(2);
  expect(component.unavailable()).toBe(true);
  select('2026-02-02');
  requests[2].error({ status: 0 });
  select('2026-02-03');
  requests[3].error({ status: 403 });
  vi.advanceTimersByTime(2001);
  expect(requests).toHaveLength(4);
});

it('shows remaining calories on an empty day, overage above goal and no balance for incomplete data', () => {
  const { requests, fixture, component } = setup();
  const balance = () => fixture.nativeElement.querySelector('.balance')?.textContent.trim();
  expect(balance()).toBeUndefined();
  requests[0].next({ records: [] });
  fixture.detectChanges();
  expect(balance()).toMatch(/2,000\s+kcal left/);
  component.entries.set([{ ...row, amount: 3000 }]);
  fixture.detectChanges();
  expect(balance()).toMatch(/400\s+kcal over/);
  component.entries.set([{ ...row, food: { ...row.food, values: { ...row.food.values, kcal: null } } }]);
  fixture.detectChanges();
  expect(balance()).toBeUndefined();
  expect(fixture.nativeElement.textContent).toContain('Partial calories');
});
