import { Component, computed, inject, input, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { AuthService } from '../../core/services/auth.service';
import { motion } from '../../shared/motion';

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
      <div [style.height.%]="level()" [style.visibility]="ml() ? 'visible' : 'hidden'">
        <i></i><i></i><i></i>
      </div>
    </div>
    <span class="splash-points" aria-hidden="true">
      @for (i of [0,1,2,3,4,5]; track i) { <i></i> }
    </span>
    <svg class="water-drop" aria-hidden="true" viewBox="0 0 30 38">
      <path d="M15 1C13 8 2 17 2 23a13 13 0 0 0 26 0C28 17 17 8 15 1Z" fill="#249bfc" />
      <path d="M15 6C11 14 5 18 5 23a10 10 0 0 0 20 0C25 18 19 13 15 6" fill="#50cfff" />
      <path
        d="M9 20Q6 26 12 29"
        fill="none"
        stroke="#fff"
        stroke-width="2.6"
        stroke-linecap="round"
      />
    </svg>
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
    :host {
      position: relative;
      overflow: visible;
    }
    .splash-points {
      position:absolute; pointer-events:none; z-index:4;
    }
    .splash-points i {
      position:absolute; width:6px; height:9px; opacity:0;
      border-radius:60% 40% 60% 40%; background:#1b83fa;
    }
    .splash-points i:nth-child(even) { background:#65c7ff }
    .water-drop {
      position: absolute;
      width: 25px;
      height: 32px;
      opacity: 0;
      pointer-events: none;
      z-index: 3;
      filter: drop-shadow(0 3px 4px #007aff38);
    }
    .water-gauge {
      isolation: isolate;
    }

    .water-gauge div::before {
      max-height: 100%;
    }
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
  private animations: Animation[] = [];

  change(delta: number, event: Event, gauge?: HTMLElement) {
    const liquid = gauge?.querySelector('div');
    const before = liquid?.getBoundingClientRect().height ?? 0;
    if (!this.save(Math.max(0, this.ml() + delta))) return;
    this.cancelDrop();
    if (!gauge || !liquid || !motion() || delta <= 0) return;
    const drop = gauge.parentElement?.querySelector<SVGElement>('.water-drop');
    if (!drop || !(event.currentTarget instanceof HTMLElement)) return;
    const from = event.currentTarget.getBoundingClientRect();
    const to = gauge.getBoundingClientRect();
    const dx = from.left + from.width / 2 - to.left - to.width / 2;
    const dy = from.top + from.height / 2 - to.top;
    const impact = Math.max(0, to.height - before - 12);
    drop.style.left = gauge.offsetLeft + to.width / 2 - 12.5 + 'px';
    drop.style.top = gauge.offsetTop - 16 + 'px';
    const end = (to.height * this.level()) / 100;
    const splash = gauge.animate(
      [
        { transform: 'scale(1)' },
        { transform: 'scale(1.09,.92)' },
        { transform: 'scale(.97,1.05)' },
        { transform: 'scale(1)' },
      ],
      { delay: 395, duration: 320, easing: 'ease-out' },
    );
    this.animations = [
      drop.animate(
        [
          { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(.25)', opacity: 0 },
          { opacity: 1, offset: 0.12 },
          {
            transform: 'translate(' + dx * 0.45 + 'px,-40px) rotate(24deg)',
            opacity: 1,
            offset: 0.45,
          },
          { transform: 'translate(0,-16px) scale(.92,1.12)', opacity: 1, offset: 0.75 },
          { transform: 'translate(0,' + impact + 'px) scale(.9,1.12)', opacity: 1, offset: 0.9 },
          { transform: 'translate(0,' + impact + 'px) scale(1.35,.2)', opacity: 0 },
        ],
        { duration: 460, easing: 'ease-in-out' },
      ),
      liquid.animate(
        [
          { height: before + 'px', opacity: before ? 1 : 0 },
          { height: end + 'px', opacity: 1 },
        ],
        { delay: 400, duration: 520, fill: 'backwards', easing: 'cubic-bezier(.17,.8,.3,1.2)' },
      ),
      splash,
    ];
    const spray = gauge.parentElement?.querySelector<HTMLElement>('.splash-points');
    if (spray && this.ml() >= this.goal() && window.innerWidth <= 900) {
      spray.style.left = gauge.offsetLeft + to.width/2 - 3 + 'px';
      spray.style.top = gauge.offsetTop + 'px';
      spray.querySelectorAll('i').forEach((bubble, i) => {
        const side = i % 2 ? 1 : -1;
        const x = side * (19 + Math.floor(i / 2) * 6);
        const y = 16 + (i % 3) * 9;
        this.animations.push(bubble.animate([
          { transform:'translate(0,0) scale(.5)', opacity:0 },
          { transform:'translate('+x*.65+'px,-'+y+'px) rotate('+side*36+'deg)', opacity:1, offset:.38 },
          { transform:'translate('+x+'px,5px)', opacity:.94, offset:.76 },
          { transform:'translate('+x+'px,23px) scale(.4)', opacity:0 }
        ], {delay:405 + i * 18, duration:490, easing:'ease-out'}));
      });
    }
  }
  private cancelDrop() {
    this.animations.forEach((animation) => animation.cancel());
    this.animations = [];
  }
  ngOnDestroy() {
    this.cancelDrop();
  }
}
