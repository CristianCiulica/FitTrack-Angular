import { vibrate } from '../core/utils/haptics';
import {
  Directive,
  ElementRef,
  inject,
  input,
  output,
  effect,
  DestroyRef,
  HostListener,
} from '@angular/core';

export function motion() {
  return (
    typeof Element.prototype.animate === 'function' &&
    !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  );
}
export function fly(target: Element | null, label: string, from?: DOMRect) {
  if (!target || !motion()) return;
  const box = target.getBoundingClientRect();
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  const dx = (from ? from.left + from.width / 2 : innerWidth * 0.32) - x;
  const dy = (from ? from.top + from.height / 2 : innerHeight * 0.8) - y;
  const dot = document.createElement('span');
  dot.className = 'flight-token';
  dot.textContent = label;
  dot.setAttribute('aria-hidden', 'true');
  dot.style.left = x + 'px';
  dot.style.top = y + 'px';
  (target.closest('dialog') || document.body).append(dot);
  const a = dot.animate(
    [
      { translate: dx + 'px ' + dy + 'px', opacity: 0, scale: '.6' },
      { opacity: 1, offset: 0.12 },
      { translate: dx * 0.5 - 32 + 'px ' + (dy * 0.5 - 46) + 'px', scale: '1', offset: 0.48 },
      { translate: '0px 0px', opacity: 0, scale: '.35' },
    ],
    { duration: 480, easing: 'ease-in-out' },
  );
  a.onfinish = a.oncancel = () => dot.remove();
  target.animate([{ scale: '1' }, { scale: '1.09' }, { scale: '1' }], {
    delay: 400,
    duration: 320,
  });
}

@Directive({ selector: '[ftSwipe]', host: { class: 'swipe-host' } })
export class SwipeAction {
  readonly ftSwipe = output<void>();
  readonly swipeDisabled = input(false);
  private el = inject(ElementRef<HTMLElement>).nativeElement;
  private start?: { x: number; y: number; id: number };
  private panel?: HTMLElement;
  private suppress = false;
  constructor() {
    inject(DestroyRef).onDestroy(() => this.reset());
  }
  @HostListener('pointerdown', ['$event']) down(e: PointerEvent) {
    if (
      !e.isPrimary ||
      e.button ||
      this.swipeDisabled() ||
      (e.target as Element).closest('input,select,textarea')
    )
      return;
    this.suppress = false;
    this.start = { x: e.clientX, y: e.clientY, id: e.pointerId };
  }
  @HostListener('pointermove', ['$event']) move(e: PointerEvent) {
    if (this.start?.id !== e.pointerId) return;
    const d = this.start.x - e.clientX;
    if (!this.panel && Math.abs(e.clientY - this.start.y) > 10) {
      this.start = undefined;
      return;
    }
    if (d < 10 && !this.panel) return;
    if (!this.panel) {
      this.suppress = true;
      this.el.setPointerCapture(e.pointerId);
      const panel = (this.panel = document.createElement('div'));
      panel.className = 'swipe-panel';
      const undo = document.createElement('button'),
        del = document.createElement('button');
      undo.type = del.type = 'button';
      undo.textContent = 'Undo';
      del.textContent = 'Delete';
      undo.onclick = () => this.reset();
      del.onclick = () => {
        this.reset();
        if (!this.swipeDisabled()) this.ftSwipe.emit();
      };
      panel.append(undo, del);
      this.el.after(panel);
      panel.style.top = this.el.offsetTop + Math.max(0, this.el.offsetHeight - 64) / 2 + 'px';
      panel.style.left = this.el.offsetLeft + this.el.offsetWidth - 154 + 'px';
      panel.style.height = Math.min(64, this.el.offsetHeight) + 'px';
    }
    const reveal = Math.min(156, Math.max(0, d));
    this.el.style.translate = -reveal + 'px';
    this.el.style.clipPath = 'inset(0 0 0 ' + reveal + 'px)';
    this.panel.style.clipPath = 'inset(0 0 0 ' + (156 - reveal) + 'px)';
  }
  @HostListener('pointercancel') reset() {
    this.start = undefined;
    this.el.style.removeProperty('translate');
    this.el.style.removeProperty('clip-path');
    this.panel?.remove();
    this.panel = undefined;
  }
  @HostListener('pointerup', ['$event']) up(e: PointerEvent) {
    if (this.start?.id !== e.pointerId) return;
    if (this.panel && this.start.x - e.clientX > 72) {
      this.el.style.translate = '-156px';
      this.el.style.clipPath = 'inset(0 0 0 156px)';
      this.panel.style.clipPath = 'none';
      this.start = undefined;
    } else this.reset();
  }
  @HostListener('document:pointerdown', ['$event']) outside(e: PointerEvent) {
    if (this.panel && !this.panel.contains(e.target as Node)) this.reset();
  }
  @HostListener('keydown.escape') escape() {
    this.reset();
  }
  private readonly clickGuard = (() => {
    const prevent = (e: MouseEvent) => {
      if (this.suppress && e.detail) {
        e.preventDefault();
        e.stopImmediatePropagation();
        this.suppress = false;
      }
    };
    this.el.addEventListener('click', prevent, true);
    inject(DestroyRef).onDestroy(() => this.el.removeEventListener('click', prevent, true));
  })();
}

type Point = { x: number; y: number; date: string };
@Directive({ selector: 'svg[ftTrend]' })
export class TrendMotion {
  readonly ftTrend = input.required<readonly Point[]>();
  readonly inspectPoint = output<string>();
  private svg = inject(ElementRef<SVGSVGElement>).nativeElement;
  private dragDate = '';
  @HostListener('pointerup') end() {
    this.dragDate = '';
  }
  private previous: readonly Point[] = [];

  constructor() {
    this.svg.style.touchAction = 'pan-y';
    effect((cleanup) => {
      const next = this.ftTrend(),
        old = this.previous;
      this.previous = next;
      if (!next.length || !old.length || !motion()) return;
      const line = this.svg.querySelector('polyline,.chart-line');
      if (!line) return;
      const n = Math.max(old.length, next.length, 2);
      const path = (p: readonly Point[]) =>
        Array.from({ length: n }, (_, i) => {
          const t = (i * (p.length - 1)) / (n - 1),
            j = Math.floor(t),
            a = p[j],
            b = p[j + 1] || a;
          return (
            (i ? 'L' : 'M') + (a.x + (b.x - a.x) * (t - j)) + ',' + (a.y + (b.y - a.y) * (t - j))
          );
        }).join(' ');
      if (CSS.supports('d', 'path("M0,0 L1,1")')) {
        const trace = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        trace.setAttribute('fill', 'none');
        trace.setAttribute('stroke', getComputedStyle(line).stroke);
        trace.setAttribute('stroke-width', '2.5');
        this.svg.append(trace);
        const anim = trace.animate(
          [old, next].map((p) => ({ d: 'path("' + path(p) + '")' })),
          { duration: 420, easing: 'ease-out' },
        );
        const fade = line.animate(
          [{ opacity: 0 }, { opacity: 0, offset: 0.8 }, { opacity: 1 }],
          420,
        );
        anim.onfinish = anim.oncancel = () => trace.remove();
        cleanup(() => {
          anim.cancel();
          fade.cancel();
          trace.remove();
        });
      }
      return;
    });
  }
  @HostListener('pointerdown', ['$event']) @HostListener('pointermove', ['$event']) inspect(
    e: PointerEvent,
  ) {
    if (!e.buttons && e.type !== 'pointerdown') return;
    const matrix = this.svg.getScreenCTM(),
      points = this.ftTrend();
    if (!matrix || !points.length) return;
    const x = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse()).x;
    const p = points.reduce((a, b) => (Math.abs(a.x - x) < Math.abs(b.x - x) ? a : b));
    if (this.dragDate !== p.date) {
      this.dragDate = p.date;
      this.inspectPoint.emit(p.date);
      if (motion() && navigator.userActivation?.isActive) vibrate('selection');
    }
  }
}
