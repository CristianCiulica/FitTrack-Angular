import { Component, OnInit, signal } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { deviceActivity } from '../../core/services/device-activity';
import { localDateKey } from '../../core/utils/weight-progress';

@Component({
  selector: 'app-device-steps',
  standalone: true,
  template: `
    @if (available()) {
      <div>
        <span>{{ source }} · Today
          <small aria-live="polite">{{ status() }}</small>
        </span>
        <button type="button" (click)="read()" [disabled]="busy()">
          {{ busy() ? 'Reading…' : 'Read steps' }}
        </button>
      </div>
    }
  `,
  styles: `
    :host { display: contents }
    div { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between;
      gap:6px; padding-top:10px; margin-top:10px; border-top:1px solid var(--hairline);
      color:var(--ink); font-size:14px; font-weight:600 }
    span { flex:1 1 150px }
    small { display:block; font-size:12px; color:var(--ink-secondary); font-weight:400 }
    button { min-height:44px; padding:0 12px; border-radius:22px; background:transparent;
      border:1px solid var(--hairline); color:var(--accent); font:inherit; cursor:pointer }
  `,
})
export class DeviceStepsComponent implements OnInit {
  readonly available = signal(false);
  readonly busy = signal(false);
  readonly source = Capacitor.getPlatform() === 'ios' ? 'Apple Health' : 'Health Connect';
  readonly status = signal('On this device only · separate from recorded steps');

  async ngOnInit() {
    if (!Capacitor.isNativePlatform()) return;
    try { this.available.set((await deviceActivity.available()).enabled); }
    catch { this.available.set(false); }
  }

  async read() {
    if (this.busy() || !this.available()) return;
    this.busy.set(true);
    const day = localDateKey();
    try {
      const count = (await deviceActivity.readToday())?.count;
      if (day !== localDateKey() || typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0) {
        this.status.set('No step data available. Check access or try again.');
      } else {
        this.status.set(count.toLocaleString() + ' steps · not added to workouts');
      }
    } catch {
      this.status.set('Could not read steps. Check access in ' + this.source + '.');
    } finally { this.busy.set(false); }
  }
}
