import { Component, DestroyRef, HostListener, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { NavigationStart, Router } from '@angular/router';
import { NzDrawerModule } from 'ng-zorro-antd/drawer';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { AuthService } from '../../../core/services/auth.service';
import { ProfileService } from '../../../core/services/profile.service';

interface MenuLink {
  label: string;
  icon: string;
  path: string;
}

@Component({
  selector: 'app-menu',
  standalone: true,
  imports: [CommonModule, NzDrawerModule, NzIconModule],
  templateUrl: './app-menu.component.html',
  styleUrls: ['./app-menu.component.scss'],
})
export class AppMenuComponent {
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly profileService = inject(ProfileService);

  readonly open = signal(false);
  readonly menuCreated = signal(false);

  readonly profile = this.profileService.profile;
  readonly displayName = this.profileService.displayName;
  readonly avatar = this.profileService.avatar;
  readonly initials = computed(() => {
    const name = this.profileService.displayName() || this.profile()?.email || '';
    const parts = name
      .trim()
      .split(/[\s@.]+/)
      .filter(Boolean);
    if (parts.length === 0) return '?';
    if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
    return (parts[0].charAt(0) + parts[1].charAt(0)).toUpperCase();
  });

  readonly links: MenuLink[] = [
    {
      label: 'Progress',
      icon: 'ft:progress',
      path: '/progress',
    },
    {
      label: 'Weight',
      icon: 'ft:weight',
      path: '/weight',
    },
    {
      label: 'Measurements',
      icon: 'ft:measure',
      path: '/measurements',
    },
    {
      label: 'Profile',
      icon: 'ft:profile',
      path: '/account',
    },
    {
      label: 'Settings',
      icon: 'ft:settings',
      path: '/settings',
    },
    { label: 'Nutrition goals', icon: 'ft:nutrition', path: '/nutrition-goals' },
  ];

  constructor() {
    this.router.events.pipe(takeUntilDestroyed(inject(DestroyRef))).subscribe((event) => {
      if (event instanceof NavigationStart) this.close();
    });
  }

  @HostListener('window:resize') onResize(): void {
    if (window.matchMedia('(min-width: 901px)').matches) this.close();
  }

  @HostListener('window:pageshow', ['$event']) onPageShow(event: PageTransitionEvent): void {
    if (event.persisted) this.close();
  }

  isCurrent(path: string): boolean {
    return this.router.url.split(/[?#]/)[0] === path;
  }

  secondary(): boolean {
    return this.links.some(item => this.isCurrent(item.path));
  }

  back(): void {
    if (history.state?.navigationId > 1 && history.length > 1) history.back();
    else void this.router.navigateByUrl(this.isCurrent('/nutrition-goals') ? '/nutrition' : '/dashboard', { replaceUrl: true });
  }

  toggle(): void {
    this.menuCreated.set(true);
    this.open.set(!this.open());
  }

  close(): void {
    this.open.set(false);
  }

  go(path: string): void {
    this.close();
    this.router.navigate([path]);
  }

  logout(): void {
    this.close();
    this.auth.logout().subscribe();
  }
}
