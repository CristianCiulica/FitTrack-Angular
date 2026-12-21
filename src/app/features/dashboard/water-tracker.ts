import { Component, computed, inject, input, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { AuthService } from '../../core/services/auth.service';
import { fly } from '../../shared/motion';

@Component({
  selector: 'ft-water',
  imports: [DatePipe],
  template: ` <dialog #editor aria-labelledby="water-title">
      <form
        (submit)="
          $event.preventDefault();
          save(total.valueAsNumber, amount.valueAsNumber, target.valueAsNumber) && editor.close()
        "
      >
        <header>
          <h2 id="water-title">Water</h2>
          <button
            type="button"
            data-window="close"
            aria-label="Close"
            (click)="editor.close()"
          ></button>
        </header>
        <label
          >Total for {{ day() | date: 'd MMM y'
          }}<span
            ><input #total type="number" inputmode="numeric" min="0" required step="1" /> ml</span
          ></label
        >
        <h3>Daily settings</h3>
        <label
          >Quick add<span
            ><input #amount type="number" inputmode="numeric" min="1" required step="1" /> ml</span
          ></label
        >
        <label
          >Daily goal<span
            ><input #target type="number" inputmode="numeric" min="1" required step="1" /> ml</span
          ></label
        >
        <p>Quick add and goal apply to all days on this device.</p>
        @if (error()) {
          <p role="alert">Couldn’t save changes on this device.</p>
        }
        <button type="submit" class="save">Save changes</button>
      </form>
    </dialog>
    <div class="water-gauge" #gauge aria-hidden="true">
      <div [hidden]="!ml()" [style.height.%]="level()"><i></i><i></i><i></i></div>
    </div>
    <div class="water-value">
      <button
        class="edit"
        type="button"
        aria-label="Edit water and goal"
        (click)="
          total.valueAsNumber = ml();
          amount.valueAsNumber = portion();
          target.valueAsNumber = goal();
          editor.showModal()
        "
      >
        Water
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          aria-hidden="true"
        >
          <path d="M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4" />
        </svg>
      </button>
      <span aria-live="polite">{{ ml() }} / {{ goal() }} ml</span>
      @if (error()) {
        <small role="alert">Storage unavailable</small>
      }
    </div>
    <button
      type="button"
      [attr.aria-label]="'Remove ' + portion() + ' ml'"
      [disabled]="!ml()"
      (click)="change(-portion(), $event)"
    >
      −
    </button>
    <button
      type="button"
      [attr.aria-label]="'Add ' + portion() + ' ml'"
      (click)="change(portion(), $event, gauge)"
    >
      +{{ portion() }} ml
    </button>`,
  styles: `
    .water-value {
      min-width: 100px;
      overflow-wrap: anywhere;
      font-variant-numeric: tabular-nums;
    }
    button.edit {
      display: flex;
      align-items: center;
      gap: 6px;
      min-height: 44px;
      margin-block: -9px -5px;
      padding: 0;
      background: transparent;
      font-size: 16px;
      font-weight: 650;
    }
    .edit svg {
      opacity: 0.6;
    }
    dialog {
      width: min(380px, calc(100vw - 32px));
      max-height: calc(100dvh - 48px);
      margin: auto;
      padding: 20px;
      border: 1px solid var(--hairline);
      border-radius: 26px;
      background: var(--surface-strong);
      color: var(--ink);
      box-shadow: 0 12px 54px #0003;
      overscroll-behavior: contain;
    }
    dialog::backdrop {
      background: #0007;
      backdrop-filter: blur(7px);
    }
    header,
    label,
    label span {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    header {
      margin-bottom: 16px;
    }
    h2,
    h3 {
      margin: 0;
      color: inherit;
      font-weight: 650;
    }
    h2 {
      font-size: 24px;
    }
    h3 {
      margin: 18px 0 4px;
      font-size: 14px;
      opacity: 0.7;
    }
    label {
      font-size: 15px;
      padding-block: 10px;
      flex-wrap: wrap;
    }
    label + label {
      border-top: 1px solid var(--hairline);
    }
    input {
      font: inherit;
      font-size: 16px;
      font-weight: 600;
      text-align: right;
      width: 100px;
      padding: 10px;
      border: 1px solid var(--hairline);
      border-radius: 14px;
      background: var(--bg);
      color: var(--ink);
    }
    p {
      font-size: 13px;
      opacity: 0.8;
      margin: 10px 0 18px;
    }
    button.save {
      background: var(--ink);
      color: var(--surface-strong);
      width: 100%;
      min-height: 48px;
    }
  `,
})
export class WaterTracker {
  readonly day = input.required<string>();
  private auth = inject(AuthService);
  private revision = signal(0);
  readonly error = signal(false);
  private key() {
    return 'fittrack.water.' + this.auth.currentUserId + '.' + this.day();
  }
  private preferences() {
    return 'fittrack.water.settings.' + this.auth.currentUserId;
  }
  private readonly settings = computed(() => {
    this.revision();
    this.auth.currentUser();
    try {
      return JSON.parse(localStorage.getItem(this.preferences()) || '{}') as {
        portion?: number;
        goal?: number;
      };
    } catch {
      return {};
    }
  });
  private positive(value?: number): value is number {
    return Number.isSafeInteger(value) && Number(value) > 0;
  }
  readonly portion = computed(() => {
    const n = this.settings()?.portion;
    return this.positive(n) ? n : 250;
  });
  readonly goal = computed(() => {
    const n = this.settings()?.goal;
    return this.positive(n) ? n : 2000;
  });
  readonly ml = computed(() => {
    this.revision();
    this.auth.currentUser();
    try {
      const n = Number(localStorage.getItem(this.key()));
      return this.positive(n) ? n : 0;
    } catch {
      return 0;
    }
  });
  readonly level = computed(() => Math.min(100, (100 * this.ml()) / this.goal()));
  save(total: number, portion?: number, goal?: number) {
    if (!this.auth.currentUserId || !Number.isSafeInteger(total) || total < 0) return false;
    if (portion !== undefined && (!this.positive(portion) || !this.positive(goal))) return false;
    try {
      localStorage.setItem(this.key(), String(total));
      if (portion !== undefined)
        localStorage.setItem(this.preferences(), JSON.stringify({ portion, goal }));
      this.error.set(false);
      return true;
    } catch {
      this.error.set(true);
      return false;
    } finally {
      this.revision.update((v) => v + 1);
    }
  }
  change(delta: number, event: Event, gauge?: HTMLElement) {
    if (this.save(Math.max(0, this.ml() + delta)) && gauge)
      fly(gauge, '◆', (event.currentTarget as HTMLElement).getBoundingClientRect());
  }
}
