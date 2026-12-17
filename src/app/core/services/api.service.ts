import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Observable, retry, timer, timeout } from 'rxjs';
import { getApiBaseUrl } from '../config/runtime-config';

// backend-ul de pe Render (plan gratuit) adoarme dupa ~15 min si porneste in
// 20-50s; reincercam GET-urile (idempotente) cu pauze crescatoare ca prima
// vizita de dimineata sa nu pice cu totul
const REQUEST_LIMIT_MS = 60_000;
const RETRY_DELAYS_MS = [2000, 5000, 12000, 20000];

function isTransient(error: unknown): boolean {
  if (!(error instanceof HttpErrorResponse)) return false;
  // status 0 = timeout/retea; 5xx si 502-504 apar cat timp serviciul se trezeste
  return error.status === 0 || error.status >= 500;
}

@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = getApiBaseUrl();

  get<T>(path: string, options?: { params?: Record<string, string>; timeout?: number }): Observable<T> {
    return this.http.get<T>(this.url(path), options).pipe(
      retry({
        count: RETRY_DELAYS_MS.length,
        delay: (error, retryCount) => {
          if (navigator.onLine === false) throw error;
          if (error instanceof HttpErrorResponse && error.status === 429 && retryCount === 1) {
            const header = error.headers.get('Retry-After');
            const seconds = Number(header);
            if (header && seconds > 0 && seconds < 50) return timer(seconds * 1000 + Math.random() * 1000);
          }
          if (!isTransient(error)) throw error;
          return timer(Math.round(RETRY_DELAYS_MS[retryCount - 1] * (0.75 + Math.random() * 0.5)));
        },
      }),
      timeout(REQUEST_LIMIT_MS),
    );
  }

  getOnce<T>(path: string, options: { params?: Record<string, string>; timeout?: number }): Observable<T> {
    return this.http.get<T>(this.url(path), options);
  }

  post<T>(path: string, body: unknown): Observable<T> {
    return this.http.post<T>(this.url(path), body).pipe(timeout(REQUEST_LIMIT_MS));
  }

  patch<T>(path: string, body: unknown): Observable<T> {
    return this.http.patch<T>(this.url(path), body).pipe(timeout(REQUEST_LIMIT_MS));
  }

  put<T>(path: string, body: unknown): Observable<T> {
    // Only upserts with a stable key can safely recover a lost response.
    const replayable = path === '/nutrition' || path.startsWith('/me/weight-entries/');
    return this.http.put<T>(this.url(path), body).pipe(
      retry({
        count: replayable ? 1 : 0,
        delay: error => {
          if (navigator.onLine === false || !(error instanceof HttpErrorResponse) || error.status !== 0)
            throw error;
          return timer(500 + Math.floor(Math.random() * 1500));
        },
      }),
      timeout(REQUEST_LIMIT_MS),
    );
  }

  delete<T>(path: string): Observable<T> {
    return this.http.delete<T>(this.url(path)).pipe(timeout(REQUEST_LIMIT_MS));
  }

  url(path: string): string {
    const trimmed = path.startsWith('/') ? path : `/${path}`;
    return `${this.baseUrl}${trimmed}`;
  }

  isApiUrl(url: string): boolean {
    return url === this.baseUrl || url.startsWith(this.baseUrl + '/');
  }
}
