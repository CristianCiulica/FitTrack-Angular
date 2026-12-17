import { NgTemplateOutlet } from '@angular/common';
import { Component, DestroyRef, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { NzMessageService } from 'ng-zorro-antd/message';
import { defer, distinctUntilChanged, finalize, fromEvent, map, merge, NEVER, race, switchMap, throwError, TimeoutError, timer } from 'rxjs';
import { AuthService } from '../../core/services/auth.service';
import { LoadingService } from '../../core/services/loading.service';
import { FitAction } from '../../shared/glisse/controls';

type Provider = 'Google' | 'Apple';

@Component({
  selector: 'app-auth-providers',
  imports: [FitAction, NgTemplateOutlet],
  host: {
    '[class.stacked]': 'stacked() || !appleEnabled',
  },
  templateUrl: './auth-providers.component.html',
  styles: `
    :host { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
    :host(.stacked) { grid-template-columns: minmax(0, 1fr); }
    ft-action { display: block; min-width: 0; --lg-edge: var(--auth-line); --lg-foreground: var(--ink); }
    .google-icon { display: inline-flex; align-items: center; }
  `,
})
export class AuthProvidersComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly message = inject(NzMessageService);
  private readonly loading = inject(LoadingService);
  private readonly destroyRef = inject(DestroyRef);
  readonly appleEnabled = window.__FITTRACK_CONFIG__?.appleSignInEnabled === true;
  readonly disabled = input(false);
  readonly stacked = input(false);
  readonly continueLabel = input(false);
  readonly busyChange = output<boolean>();
  readonly pending = signal<Provider | null>(null);

  signIn(provider: Provider): void {
    if (this.disabled() || this.pending()) return;
    this.pending.set(provider);
    this.busyChange.emit(true);
    // A user may need several minutes in the provider window (for example for MFA).
    const returned = merge(
      fromEvent(window, 'focus').pipe(map(() => !document.hidden)),
      fromEvent(window, 'blur').pipe(map(() => false)),
      fromEvent(document, 'visibilitychange').pipe(map(() => !document.hidden && document.hasFocus())),
    ).pipe(
      distinctUntilChanged(),
      switchMap(active => active ? timer(10_000) : NEVER),
      switchMap(() => throwError(() => new TimeoutError())),
    );
    const request = defer(() => provider === 'Google'
      ? this.auth.signInWithGoogle()
      : this.auth.signInWithApple());
    race(returned, request).pipe(takeUntilDestroyed(this.destroyRef), finalize(() => {
      this.pending.set(null);
      this.busyChange.emit(false);
    })).subscribe({
      next: () => {
        this.loading.showAfterNextNavigation(1000);
        void this.router.navigate(['/dashboard']);
      },
      error: (error: { code?: string }) => {
        if (error instanceof TimeoutError) {
          this.message.info(`${provider} sign-in timed out. Please try again.`);
          void this.router.navigate(['/auth/login'], { replaceUrl: true });
          return;
        }
        switch (error.code) {
          case 'auth/popup-closed-by-user':
          case 'auth/cancelled-popup-request':
            return;
          case 'auth/popup-blocked':
            this.message.error(`Allow pop-ups for FitTrack, then try ${provider} again.`); return;
          case 'auth/network-request-failed':
            this.message.error('Check your connection and try again.'); return;
          case 'auth/account-exists-with-different-credential':
            this.message.error('This email already has a FitTrack account. Use your original sign-in method.'); return;
          case 'auth/operation-not-allowed':
          case 'auth/unauthorized-domain':
            this.message.error(`${provider} sign-in is currently unavailable on FitTrack.`); return;
          default:
            this.message.error(`${provider} sign-in failed. Please try again.`);
        }
      },
    });
  }
}
