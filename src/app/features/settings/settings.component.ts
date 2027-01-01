import { feedbackAvailable, feedbackEnabled, setFeedback } from '../../core/utils/haptics';
import { FitAction } from '../../shared/glisse/controls';
import { achievementReportHtml } from '../../core/utils/activity-export';
import { Component, HostListener, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Auth, signOut } from '@angular/fire/auth';
import { NzLayoutModule } from 'ng-zorro-antd/layout';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzCardModule } from 'ng-zorro-antd/card';
import { ConfirmationService } from '../../shared/components/confirmation';
import { NzMessageService } from 'ng-zorro-antd/message';
import { AppMenuComponent } from '../../shared/components/app-menu/app-menu.component';
import { AuthService } from '../../core/services/auth.service';
import { ProfileService } from '../../core/services/profile.service';
import { Units } from '../../core/models/user-profile.model';
import { mobileThemes, ThemeService } from '../../core/services/theme.service';
import { WorkoutService } from '../../core/services/workout.service';
import { RunningSessionService } from '../../core/services/running-session.service';
import { WeightService } from '../../core/services/weight.service';
import { NativeRunService } from '../../core/services/native-run.service';
import { finalize, firstValueFrom } from 'rxjs';

@Component({
  selector: 'app-settings',
  standalone: true,
  imports: [
    FitAction,
    CommonModule,
    FormsModule,
    NzLayoutModule,
    NzButtonModule,
    NzIconModule,
    NzCardModule,
    AppMenuComponent,
  ],
  templateUrl: './settings.component.html',
  styleUrls: ['./settings.component.scss'],
})
export class SettingsComponent implements OnInit {
  readonly canVibrate = feedbackAvailable();
  readonly feedback = signal(feedbackEnabled());
  toggleFeedback() {
    this.feedback.update(value => !value);
    setFeedback(this.feedback());
  }
  readonly canExpand = !!document.fullscreenEnabled && !window.matchMedia?.('(display-mode: fullscreen)').matches;
  readonly expanded = signal(!!document.fullscreenElement);
  readonly fullscreenFailed = signal(false);
  @HostListener('document:fullscreenchange')
  updateFullscreen() { this.expanded.set(!!document.fullscreenElement); }
  async toggleFullscreen() {
    this.fullscreenFailed.set(false);
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen({navigationUI:'hide'});
    } catch { this.fullscreenFailed.set(true); }
  }
  private readonly confirmation = inject(ConfirmationService);
  readonly appearance = inject(ThemeService);
  readonly effectOptions = ['glass', 'blur'] as const;
  readonly mobileThemes = mobileThemes;
  readonly appearanceOptions = ['light', 'dark', 'system'] as const;
  private readonly profileService = inject(ProfileService);
  private readonly auth = inject(AuthService);
  private readonly firebaseAuth = inject(Auth);
  private readonly router = inject(Router);
  private readonly message = inject(NzMessageService);

  readonly units = this.profileService.units;
  readonly deleting = signal(false);
  readonly exporting = signal(false);
  readonly exportingPdf = signal(false);
  private readonly workouts = inject(WorkoutService);
  private readonly runs = inject(RunningSessionService);
  private readonly weights = inject(WeightService);
  private readonly nativeRun = inject(NativeRunService);

  readonly profilePending = signal(true);

  ngOnInit(): void {
    this.profileService.load().pipe(finalize(() => this.profilePending.set(false))).subscribe({
      error: () => this.message.error('Could not load your profile. Check your connection.'),
    });
  }

  setUnits(units: Units): void {
    if (this.units() === units) return;
    this.profileService.patch({ units }).subscribe({
      error: () => this.message.error('Could not update units.'),
    });
  }

  exportData(): void {
    if (this.exporting()) return;
    this.exporting.set(true);
    this.profileService
      .exportData()
      .pipe(finalize(() => this.exporting.set(false)))
      .subscribe({
        error: () =>
          this.message.error('Could not export your data. Check your connection and try again.'),
      });
  }

  exportPdf(): void {
    if (this.exportingPdf()) return;
    const report = window.open('', '_blank');
    if (!report) {
      this.message.error('Allow pop-ups to open your PDF report.');
      return;
    }
    report.opener = null;
    report.document.body.textContent = 'Preparing your FitTrack achievements…';
    this.exportingPdf.set(true);
    this.profileService
      .getExportData()
      .pipe(finalize(() => this.exportingPdf.set(false)))
      .subscribe({
        next: (data) => {
          if (report.closed) return;
          report.document.open();
          report.document.write(achievementReportHtml(data));
          report.document.close();
          void report.document.fonts.ready.then(() => {
            if (!report.closed) {
              report.focus();
              report.print();
            }
          });
        },
        error: () => {
          report.close();
          this.message.error('Could not export your achievements. Please try again.');
        },
      });
  }

  confirmDeleteAccount(): void {
    this.confirmation.confirm({
      nzTitle: 'Delete your account?',
      nzContent: "Your profile, workouts, runs, weight entries and nutrition data will be permanently deleted. This can't be undone.",
      nzCancelText: 'Keep account', nzOkText: 'Delete account', nzOkDanger: true,
      nzOnOk: () => this.deleteAccount(),
    });
  }

  async deleteAccount(): Promise<boolean> {
    if (this.deleting()) return false;
    const uid = this.auth.currentUserId;
    this.deleting.set(true);
    try {
      await firstValueFrom(this.profileService.deleteAccount());
      this.workouts.eraseCache(uid);
      this.runs.eraseCache(uid);
      this.weights.eraseCache(uid);
      const [checkpoint, session] = await Promise.allSettled([
        this.nativeRun.clear(uid),
        signOut(this.firebaseAuth),
      ]);
      if (session.status === 'rejected' || checkpoint.status === 'rejected') {
        this.message.warning('Account deleted. Restart FitTrack to finish closing this session.');
      } else {
        this.message.success('Your account has been deleted.');
      }
      void this.router.navigate(['/auth/register'], { replaceUrl: true });
      return true;
    } catch (error) {
      if ((error as { error?: { error?: string } }).error?.error !== 'recent-login-required') throw error;
      this.confirmation.confirm({
        nzTitle: 'Sign in again to delete your account',
        nzContent: 'For your security, sign in again and return to Settings to confirm deletion within five minutes.',
        nzCancelText: 'Cancel', nzOkText: 'Sign in again',
        nzOnOk: () => firstValueFrom(this.auth.logout()),
      });
      return true;
    } finally {
      this.deleting.set(false);
    }
  }

  logout(): void {
    this.auth.logout().subscribe();
  }
}
