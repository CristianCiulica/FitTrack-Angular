import { Injectable } from '@angular/core';
import { PreloadingStrategy, Route } from '@angular/router';
import { catchError, EMPTY, Observable, switchMap } from 'rxjs';

/** Prepare the main tabs after input/painting, without using a metered connection. */
@Injectable({ providedIn: 'root' })
export class IdlePreloadingService implements PreloadingStrategy {
  preload(route: Route, load: () => Observable<unknown>): Observable<unknown> {
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (!['dashboard', 'workouts', 'start-workout', 'bmi', 'running', 'weight', 'account', 'settings'].includes(route.path ?? '')
      || document.hidden || !navigator.onLine || connection?.saveData || ['slow-2g', '2g', '3g'].includes(connection?.effectiveType ?? '')) return EMPTY;
    return new Observable<void>(subscriber => {
      const ready = () => {
        if (!document.hidden && navigator.onLine && !connection?.saveData) subscriber.next();
        subscriber.complete();
      };
      if ('requestIdleCallback' in window) {
        const id = window.requestIdleCallback(ready);
        return () => window.cancelIdleCallback(id);
      }
      const id = setTimeout(ready, 800);
      return () => clearTimeout(id);
    }).pipe(switchMap(load), catchError(() => EMPTY));
  }
}
