import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { ApiService } from './api.service';

describe('Network recovery', () => {
  let api: ApiService;
  let http: HttpTestingController;
  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(ApiService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => {
    vi.useRealTimers();
    http.verify();
  });
  it('respects Retry-After on a throttled read and stops on a second 429', () => {
    const error = vi.fn();
    const url = api.url('/workouts');
    const limited = { status: 429, statusText: 'Too Many Requests', headers: { 'Retry-After': '3' } };
    api.get('/workouts').subscribe({ error });
    http.expectOne(url).flush({}, limited);
    vi.advanceTimersByTime(2999);
    http.expectNone(url);
    vi.advanceTimersByTime(1001);
    http.expectOne(url).flush({}, limited);
    vi.advanceTimersByTime(5000);
    expect(error).toHaveBeenCalledOnce();
  });
  it('replays a disconnected weigh-in once with the same day and body', () => {
    const path = '/me/weight-entries/2025-01-15';
    const ok = vi.fn();
    api.put(path, { weightKg: 75 }).subscribe(ok);
    http.expectOne(api.url(path)).error(new ProgressEvent('error'));
    vi.advanceTimersByTime(2001);
    const retry = http.expectOne(api.url(path));
    expect(retry.request.body).toEqual({ weightKg: 75 });
    retry.flush({ saved: true });
    expect(ok).toHaveBeenCalledOnce();
  });
  it('does not repeat validation failures or destructive requests', () => {
    const error = vi.fn();
    api.put('/nutrition', []).subscribe({ error });
    http.expectOne(api.url('/nutrition')).flush({}, { status: 400, statusText: 'invalid' });
    api.delete('/me').subscribe({ error });
    http.expectOne(api.url('/me')).error(new ProgressEvent('error'));
    vi.advanceTimersByTime(5000);
    expect(error).toHaveBeenCalledTimes(2);
  });
});
