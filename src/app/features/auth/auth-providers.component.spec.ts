import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { NzMessageService } from 'ng-zorro-antd/message';
import { NEVER, Subject } from 'rxjs';
import { vi } from 'vitest';
import { AuthService } from '../../core/services/auth.service';
import { LoadingService } from '../../core/services/loading.service';
import { AuthProvidersComponent } from './auth-providers.component';

it.each(['Google', 'Apple'] as const)('allows time in %s, then recovers ten seconds after returning', (provider) => {
  vi.useFakeTimers();
  try {
    const first = new Subject<void>();
    const signInWithGoogle = vi.fn().mockReturnValueOnce(first).mockReturnValue(NEVER);
    const navigate = vi.fn().mockResolvedValue(true);
    TestBed.configureTestingModule({
      imports: [AuthProvidersComponent],
      providers: [
        { provide: AuthService, useValue: { signInWithGoogle, signInWithApple: signInWithGoogle } },
        { provide: Router, useValue: { navigate } },
        { provide: LoadingService, useValue: { showAfterNextNavigation: vi.fn() } },
        { provide: NzMessageService, useValue: { info: vi.fn() } },
      ],
    });
    const fixture = TestBed.createComponent(AuthProvidersComponent);
    const component = fixture.componentInstance;
    const busy = vi.fn();
    component.busyChange.subscribe(busy);

    component.signIn(provider);
    window.dispatchEvent(new Event('blur'));
    vi.advanceTimersByTime(45_000);
    expect(component.pending()).toBe(provider);
    window.dispatchEvent(new Event('focus'));
    vi.advanceTimersByTime(5_000);
    window.dispatchEvent(new Event('blur'));
    vi.advanceTimersByTime(12_000);
    window.dispatchEvent(new Event('focus'));
    vi.advanceTimersByTime(9_999);
    expect(component.pending()).toBe(provider);
    expect(navigate).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(component.pending()).toBeNull();
    expect(busy.mock.calls).toEqual([[true], [false]]);
    expect(navigate).toHaveBeenCalledWith(['/auth/login'], { replaceUrl: true });

    first.next();
    expect(navigate).toHaveBeenCalledTimes(1);
    component.signIn(provider);
    expect(signInWithGoogle).toHaveBeenCalledTimes(2);
    fixture.destroy();
  } finally {
    vi.useRealTimers();
  }
});
