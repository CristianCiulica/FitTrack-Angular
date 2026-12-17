import { HttpContextToken, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Auth, user } from '@angular/fire/auth';
import { from, switchMap, take } from 'rxjs';
import { getApiBaseUrl } from '../config/runtime-config';

// HttpContext survives RxJS retries. Never replay a previous owner's work
// after a logout or a switch to another account during the retry delay.
const REQUEST_OWNER = new HttpContextToken<string | null>(() => null);

export const firebaseAuthInterceptor: HttpInterceptorFn = (req, next) => {
  const baseUrl = getApiBaseUrl();
  if (req.url !== baseUrl && !req.url.startsWith(baseUrl + '/')) {
    return next(req);
  }

  const auth = inject(Auth);

  // Asteptam ca Firebase sa termine restaurarea sesiunii (persistence) inainte de a
  // trimite requestul. Daca citim auth.currentUser sincron, la boot e inca null si
  // requestul pleaca fara token -> 401.
  return user(auth).pipe(
    take(1),
    switchMap((currentUser) => {
      const owner = currentUser?.uid ?? null;
      if (req.context.has(REQUEST_OWNER) && req.context.get(REQUEST_OWNER) !== owner)
        throw new Error('Account changed while waiting for the API');
      req.context.set(REQUEST_OWNER, owner);
      return from(currentUser ? currentUser.getIdToken() : Promise.resolve(null)).pipe(
        switchMap((token) => {
          if ((auth.currentUser?.uid ?? null) !== owner)
            throw new Error('Account changed during authentication');
          if (!token) return next(req);
          const authReq = req.clone({
            setHeaders: { Authorization: `Bearer ${token}` },
          });
          return next(authReq);
        }),
      );
    }),
  );
};
