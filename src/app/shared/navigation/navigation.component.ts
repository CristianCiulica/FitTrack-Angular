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
              <a [routerLink]="tab.path" routerLinkActive="current" ariaCurrentWhenActive="page">
                <span><svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="tab.icon"/></svg></span>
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
    { path:'/dashboard', name:'Home', icon:'M3 10.4 12 3l9 7.4V20a1 1 0 0 1-1 1h-5v-8H9v8H4a1 1 0 0 1-1-1z' },
    { path:'/workouts', name:'History', icon:'M3 5v5h5M3 10a9 9 0 1 1 2 8M12 7v5l4 2' },
    { path:'/start-workout', name:'Workout', icon:'M2 10v4m3-8v12m3-14v16m0-8h8m0-8v16m3-14v12m3-8v4' },
    { path:'/running', name:'Run', icon:'M14 4a1.4 1.4 0 1 0 0-.1M5 11l2-3 5-1 3 4 4 1M12 7l-2 7 5 3v5M10 14l-2 4H3' },
    { path:'/nutrition', name:'Nutrition', icon:'M12 8C1 2 1 16 7 21c2 2 3 0 5 0s3 2 5 0C23 16 23 2 12 8ZM12 6q0-4 5-4-1 4-5 4Z' }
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
