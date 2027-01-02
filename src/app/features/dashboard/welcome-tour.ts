import { Component, DestroyRef, HostListener, afterNextRender, inject, signal } from '@angular/core';
import { Router, NavigationEnd, NavigationCancel, NavigationError, NavigationSkipped } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AuthService } from '../../core/services/auth.service';

@Component({
  selector: 'ft-welcome-tour',
  template: `
    @if (box(); as rect) {
      <div class="spot" [style.top.px]="rect.top" [style.left.px]="rect.left"
        [style.width.px]="rect.width" [style.height.px]="rect.height"></div>
      <button type="button" class="skip" (click)="finish()">Skip tour</button>
      <section [style.bottom.px]="rect.bottom">
        <div role="status" aria-atomic="true">
          <small>FitTrack · {{ step()+1 }} / {{ stops.length }}</small>
          <h2>{{ stops[step()][1] }}</h2>
          {{ stops[step()][2] }}
        </div>
        @if (step() === 0) {
          <button type="button" class="next" (click)="advance()">Next</button>
        }
      </section>
    }
  `,
  styles: `
    :host {pointer-events:none;position:fixed;inset:0;z-index:2147483640;overflow:hidden}
    .spot,.skip,section {position:absolute;border-radius:22px}
    .spot {box-shadow:0 0 0 200vmax #030913b8;outline:2px solid #b1ceff}
    button {pointer-events:auto;padding:12px 18px;border-radius:24px;min-height:44px}
    .skip {top:max(env(safe-area-inset-top),16px);right:16px;background:#172440;color:white;border:1.5px solid #b1ceff}
    .next {display:block;margin:10px 0 0 auto;background:#0842a0;color:white;border:none}
    section {left:16px;right:16px;background:#e4eeff;color:#10294b;padding:18px;font-size:15px;line-height:1.45}
    h2 {color:inherit;margin:4px 0;font-size:21px}
    @media(prefers-reduced-motion:no-preference) {
      .spot {animation:pulse 1.5s ease-in-out infinite}
      @keyframes pulse {50%{outline-offset:2px;outline-color:#fff}}
    }
  `
})
export class WelcomeTour {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private observer?: ResizeObserver;
  private target?: HTMLElement;
  private pending = false;
  private frame = 0;
  private key = '';
  readonly step = signal(0);
  readonly box = signal<{left:number;top:number;width:number;height:number;bottom:number}|null>(null);
  readonly stops = [
    ['dashboard', 'Welcome to Home', 'Check your activity rings, see today’s calories and log water.'],
    ['workouts', 'See your history', 'Tap History to review past workouts, runs and progress.'],
    ['start-workout', 'Choose a workout', 'Tap Workout to find a plan or start a single session.'],
    ['running', 'Record a run', 'Tap Run to explore GPS tracking and live pace.'],
    ['nutrition', 'Track your meals', 'Tap Nutrition to log food and check calories.'],
    ['dashboard', 'You’re ready!', 'Tap Home to finish the tour.'],
  ];

  constructor() {
    inject(DestroyRef).onDestroy(() => this.pause());
    this.router.events.pipe(takeUntilDestroyed()).subscribe(event => {
      if (event instanceof NavigationCancel || event instanceof NavigationError) this.pending = false;
      if (!(event instanceof NavigationEnd || event instanceof NavigationSkipped)) return;
      if (!this.key) return this.start();
      const path = event instanceof NavigationEnd ? event.urlAfterRedirects : event.url;
      if (this.pending && path.split(/[?#]/)[0] === '/' + this.stops[this.step()][0]) {
        this.advance();
      } else {
        this.pending = false;
        this.locate();
      }
    });
    afterNextRender(() => this.start());
  }

  private start() {
    const uid = this.auth.currentUserId;
    if (this.key || !uid || innerWidth > 900) return;
    const key = 'fittrack.tour.v1.' + uid;
    let saved: string | null = null;
    try { saved = localStorage.getItem(key); } catch {}
    const welcome = history.state?.fitTrackWelcome;
    if (welcome) history.replaceState({...history.state, fitTrackWelcome:false}, '');
    // Legacy "shown" cannot distinguish a completed tour from an abandoned one.
    if (!welcome && (!saved || !/^\d+$/.test(saved))) return;
    if (saved === 'done' || saved === 'shown') return;
    const index = Number(saved);
    this.step.set(Number.isInteger(index) && index >= 0 && index < this.stops.length ? index : 0);
    this.key = key;
    this.remember(String(this.step()));
    document.addEventListener('click', this.guard, true);
    document.addEventListener('touchmove', this.block, {passive:false});
    this.locate();
  }

  private remember(value: string) {
    try { localStorage.setItem(this.key, value); } catch {}
  }

  advance() {
    this.pending = false;
    if (this.step() === this.stops.length - 1) return this.finish();
    this.step.update(i => i + 1);
    this.remember(String(this.step()));
    this.target = undefined;
    this.locate();
  }

  private block = (event: Event) => event.preventDefault();
  private guard = (event: MouseEvent) => {
    const el = event.target;
    if (!(el instanceof Element) || el.closest('ft-welcome-tour button')) return;
    if (!this.pending && this.target?.contains(el)) {
      if (this.step() !== 0) {
        this.pending = true;
        return;
      }
      this.advance();
    }
    event.stopImmediatePropagation();
    event.preventDefault();
  };

  @HostListener('window:resize')
  locate() {
    if (!this.key) return;
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => {
      const item = Array.from(document.querySelectorAll<HTMLAnchorElement>('.m-dock a')).find(
        link => link.pathname.endsWith('/' + this.stops[this.step()][0]),
      );
      if (!item?.offsetWidth) return this.pause();
      if (this.target !== item) {
        this.target = item;
        this.observer?.disconnect();
        this.observer = new ResizeObserver(() => this.locate());
        this.observer.observe(item);
        item.focus({preventScroll:true});
      }
      // Leave space for the animated outline at both edges of the screen.
      const rect = item.getBoundingClientRect();
      const left = Math.max(6, rect.left);
      const width = Math.min(innerWidth - 6, rect.right) - left;
      const height = Math.min(innerHeight - 6, rect.bottom) - rect.top;
      this.box.set({left, top:rect.top, width, height, bottom:innerHeight - rect.top + 18});
    });
  }

  @HostListener('document:keydown.escape')
  finish() {
    if (!this.key) return;
    this.remember('done');
    this.pause();
  }

  private pause() {
    this.key = '';
    this.pending = false;
    this.target = undefined;
    this.observer?.disconnect();
    cancelAnimationFrame(this.frame);
    document.removeEventListener('click', this.guard, true);
    document.removeEventListener('touchmove', this.block);
    this.box.set(null);
  }
}
