import {captureCard} from '../card-motion';
import { installEdgeScroll } from '../edge-scroll';
import { Component, DestroyRef, ElementRef, HostListener, computed, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { AuthService } from '../../core/services/auth.service';
import { FitTabBar } from '../glisse/controls';

@Component({
  selector: 'ft-navigation',
  imports: [RouterLink, RouterLinkActive, RouterOutlet, NzIconModule, FitTabBar],
  host: {
    '[class.ft-mountain-theme]': 'showMountainBg()',
    '[class.ft-gradient-theme]': 'gradientPage()',
    '[class.ft-dashboard-theme]': 'isDashboard()',
  },
  template: `
    <aside [class.m-secondary]="!desktop() && !isRoot()">
      <div class="bar">
        <div class="wordmark">FitTrack<span>.</span></div>
        @if (desktop()) {
          <ft-tab-bar [desktop]="true" />
        } @else if (isRoot()) {
          <nav class="m-dock" aria-label="Main navigation">
            @for (tab of tabs; track tab.path) {
              <a [attr.data-tab]="tab.icon" [routerLink]="tab.path" (click)="animateTab($event)" routerLinkActive="current" ariaCurrentWhenActive="page">
                <span><svg class="m-symbol" viewBox="0 0 24 24" aria-hidden="true"><use [attr.href]="'images/rounded.svg#' + tab.icon"/></svg></span>
                {{tab.name}}
              </a>
            }
          </nav>
        }
        <details #account class="account-menu" (keydown.escape)="dismiss($event)">
          <summary aria-label="Account menu" title="Account menu"><span nz-icon nzType="user"></span></summary>
          <nav aria-label="Account">
            @for (item of secondary; track item[0]) {
              <a [routerLink]="item[0]" routerLinkActive="current" ariaCurrentWhenActive="page">
                <span nz-icon [nzType]="item[2]" aria-hidden="true"></span>{{ item[1] }}
              </a>
            }
            <button type="button" (click)="logout()"><span nz-icon nzType="ft:sign-out"></span>Log out</button>
          </nav>
        </details>
      </div>
    </aside>
    <router-outlet />
  `,
  styleUrl: './navigation.component.css',
})
export class NavigationComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly account = viewChild<ElementRef<HTMLDetailsElement>>('account');
  private readonly wide = window.matchMedia('(min-width: 901px)');
  readonly desktop = signal(this.wide.matches);
  readonly currentUrl = signal(this.router.url);
  readonly tabs = [
    { path:'/dashboard', name:'Home', icon:'home' },
    { path:'/workouts', name:'History', icon:'history' },
    { path:'/start-workout', name:'Workout', icon:'workout' },
    { path:'/running', name:'Run', icon:'run' },
    { path:'/nutrition', name:'Nutrition', icon:'apple' }
  ];
  readonly isRoot = computed(() => this.tabs.some(tab => this.currentUrl().split(/[?#]/)[0] === tab.path));
  readonly isDashboard = computed(() => this.currentUrl().startsWith('/dashboard'));
  readonly gradientPage = computed(() => !this.currentUrl().startsWith('/running'));
  readonly showMountainBg = computed(() => {
    const url = this.currentUrl();
    return !url.startsWith('/dashboard') && !url.startsWith('/running');
  });
  readonly secondary = [
    ['/account', 'Profile', 'user'], ['/weight', 'Weight', 'ft:weight'],
    ['/measurements', 'Measurements', 'ft:measure'], ['/settings', 'Settings', 'setting'],
    ['/nutrition-goals', 'Nutrition goals', 'ft:nutrition'],
  ];
  constructor() {
    installEdgeScroll();
    document.addEventListener('click',captureCard,true);
    inject(DestroyRef).onDestroy(()=>document.removeEventListener('click',captureCard,true));
    const resize = () => { this.desktop.set(this.wide.matches); this.closeMenu(); };
    this.wide.addEventListener('change', resize);
    inject(DestroyRef).onDestroy(() => this.wide.removeEventListener('change', resize));
    this.router.events.pipe(takeUntilDestroyed()).subscribe(event => {
      if (event instanceof NavigationEnd) {
        this.currentUrl.set(event.urlAfterRedirects);
        this.closeMenu();
      }
    });
  }
  animateTab(event: MouseEvent): void {
    const link = event.currentTarget as HTMLElement;
    const icon = link.querySelector('svg');
    if (!icon?.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const gestures: Record<string, string[]> = {
      home: ['scale(1)', 'translateY(-4px) scale(1.08)', 'scale(1)'],
      history: ['rotate(0)', 'rotate(-65deg)', 'rotate(0)'],
      workout: ['translateY(0)', 'translateY(-5px) rotate(12deg)', 'translateY(0)'],
      run: ['translateX(0)', 'translateX(-3px)', 'translateX(4px) rotate(9deg)', 'translateX(0)'],
      apple: ['rotate(0)', 'rotate(-15deg)', 'rotate(12deg)', 'rotate(0)']
    };
    const transform = gestures[link.dataset['tab'] ?? ''];
    if (transform) icon.animate({ transform }, { duration: 310, easing: 'ease-out' });
  }

  private closeMenu(): void {
    const details = this.account()?.nativeElement;
    if (details) details.open = false;
  }
  @HostListener('document:click', ['$event'])
  outside(event: MouseEvent): void {
    const details = this.account()?.nativeElement;
    if (details?.open && !details.contains(event.target as Node)) details.open = false;
  }
  dismiss(event: Event): void {
    const details = this.account()?.nativeElement;
    if (!details?.open) return;
    event.preventDefault();
    details.open = false;
    details.querySelector('summary')?.focus();
  }
  logout(): void {
    this.closeMenu();
    this.auth.logout().subscribe();
  }
}
