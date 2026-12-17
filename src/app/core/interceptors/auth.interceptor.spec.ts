import { HttpRequest, HttpResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of } from 'rxjs';
import { vi } from 'vitest';
import { Auth } from '@angular/fire/auth';
import { getApiBaseUrl } from '../config/runtime-config';
import { firebaseAuthInterceptor } from './auth.interceptor';

vi.mock('@angular/fire/auth', async () => {
  const { of } = await import('rxjs');
  return { Auth: class {}, user: (auth: any) => of(auth.currentUser) };
});
it('does not send a retry under a newly signed in account', async () => {
  const auth = { currentUser: { uid: 'alice', getIdToken: async () => 'alice-test' } };
  TestBed.configureTestingModule({ providers: [{ provide: Auth, useValue: auth }] });
  const next = vi.fn(() => of(new HttpResponse({ status: 200 })));
  const request = new HttpRequest('PUT', getApiBaseUrl() + '/nutrition', []);
  const send = () =>
    TestBed.runInInjectionContext(() => firstValueFrom(firebaseAuthInterceptor(request, next)));
  await send();
  auth.currentUser = { uid: 'bob', getIdToken: async () => 'bob-test' };
  await expect(send()).rejects.toThrow('Account changed');
  expect(next).toHaveBeenCalledOnce();
});
