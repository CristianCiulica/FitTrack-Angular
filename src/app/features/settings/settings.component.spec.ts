import { TestBed } from '@angular/core/testing';
import { Auth } from '@angular/fire/auth';
import { Router } from '@angular/router';
import { NzMessageService } from 'ng-zorro-antd/message';
import { Subject } from 'rxjs';
import { vi } from 'vitest';
import { AuthService } from '../../core/services/auth.service';
import { ProfileService } from '../../core/services/profile.service';
import { RunningSessionService } from '../../core/services/running-session.service';
import { NativeRunService } from '../../core/services/native-run.service';
import { ThemeService } from '../../core/services/theme.service';
import { WorkoutService } from '../../core/services/workout.service';
import { WeightService } from '../../core/services/weight.service';
import { ConfirmationService } from '../../shared/components/confirmation';
import { SettingsComponent } from './settings.component';

it('keeps deletion pending, rejects duplicate taps and lets the confirmation retry a failure', async () => {
  const request = new Subject<void>();
  const deleteAccount = vi.fn(() => request);
  const eraseCache = vi.fn();
  const confirm = vi.fn();
  TestBed.configureTestingModule({ providers: [
    { provide: ConfirmationService, useValue: { confirm } },
    { provide: ProfileService, useValue: { deleteAccount } },
    { provide: AuthService, useValue: { currentUserId: 'qa' } },
    ...[WorkoutService, WeightService, RunningSessionService].map(provide => ({ provide, useValue: { eraseCache } })),
    ...[ThemeService, Router, Auth, NzMessageService, NativeRunService].map(provide => ({ provide, useValue: {} })),
  ] });
  const settings = TestBed.runInInjectionContext(() => new SettingsComponent());
  settings.confirmDeleteAccount();
  const action = confirm.mock.calls[0][0].nzOnOk;
  const first = action();
  expect(settings.deleting()).toBe(true);
  await expect(action()).resolves.toBe(false);
  expect(deleteAccount).toHaveBeenCalledOnce();
  request.error(new Error('Offline'));
  await expect(first).rejects.toThrow('Offline');
  expect(settings.deleting()).toBe(false);
  expect(eraseCache).not.toHaveBeenCalled();
  await expect(action()).rejects.toThrow('Offline');
  expect(deleteAccount).toHaveBeenCalledTimes(2);
});
