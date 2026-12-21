import { Component, computed, inject, input, signal } from '@angular/core';
import { AuthService } from '../../core/services/auth.service';
import { fly } from '../../shared/motion';

@Component({
  selector: 'ft-water',
  template: ` <div class="water-gauge" #gauge aria-hidden="true">
      <div [hidden]="!ml()" [style.height.%]="level()"><i></i><i></i><i></i></div>
    </div>
    <div class="water-value">
      <strong>Water</strong><span aria-live="polite">{{ ml() }} ml</span
      ><small>{{ error() ? 'Storage unavailable' : 'On this device' }}</small>
    </div>
    <button
      type="button"
      aria-label="Remove 250 ml"
      [disabled]="!ml()"
      (click)="change(-250, $event)"
    >
      −
    </button>
    <button type="button" aria-label="Add 250 ml" (click)="change(250, $event, gauge)">
      +250 ml
    </button>`,
})
export class WaterTracker {
  readonly day = input.required<string>();
  private auth = inject(AuthService);
  private revision = signal(0);
  readonly error = signal(false);
  private key() {
    return 'fittrack.water.' + this.auth.currentUserId + '.' + this.day();
  }
  readonly ml = computed(() => {
    this.revision();
    this.auth.currentUser();
    try {
      return Math.max(0, Number(localStorage.getItem(this.key())) || 0);
    } catch {
      return 0;
    }
  });
  readonly level = computed(() => Math.min(100, this.ml() / 20));
  change(delta: number, event: Event, gauge?: HTMLElement) {
    if (!this.auth.currentUserId) return;
    try {
      localStorage.setItem(this.key(), String(Math.max(0, this.ml() + delta)));
      this.revision.update((v) => v + 1);
      this.error.set(false);
    } catch {
      this.error.set(true);
      return;
    }
    if (gauge) fly(gauge, '◆', (event.currentTarget as HTMLElement).getBoundingClientRect());
  }
}
