import { Component, effect, inject, input, signal } from '@angular/core';
import { RunningSession } from '../../core/models/running-session.model';
import { ApiService } from '../../core/services/api.service';
import { RouteMapComponent } from '../../shared/components/route-map/route-map.component';

@Component({
  selector: 'app-history-route',
  imports: [RouteMapComponent],
  template: `
    @if (route(); as points) {
      <app-route-map [route]="points" />
    } @else if (failed()) {
      <button type="button" (click)="attempt.set(attempt() + 1)">Route unavailable · Try again</button>
    } @else {
      <span role="status">Loading route…</span>
    }
  `,
  styles: `
    :host { display:grid; overflow:hidden; background:var(--surface-strong); }
    app-route-map { height:100%; min-width:0; border-radius:inherit; }
    button, span { place-self:center; color:var(--ink); }
    button { min-height:48px; background:transparent; border:0; cursor:pointer; font:inherit; }
  `,
})
export class HistoryRouteComponent {
  readonly run = input.required<RunningSession>();
  readonly attempt = signal(0);
  readonly failed = signal(false);
  readonly route = signal<RunningSession['route']>(undefined);
  private readonly api = inject(ApiService);

  constructor() {
    effect(cleanup => {
      const session = this.run();
      this.attempt();
      this.failed.set(false);
      this.route.set(session.route);
      if (!session.routeDeferred) return;
      const request = this.api.getOnce<{ route: [number, number][] }>(
        '/running-sessions/' + encodeURIComponent(session.id) + '/route', { timeout: 12000 },
      ).subscribe({
        next: result => this.route.set(result.route),
        error: () => this.failed.set(true),
      });
      cleanup(() => request.unsubscribe());
    });
  }
}
