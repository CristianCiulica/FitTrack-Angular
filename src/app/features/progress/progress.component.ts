import { romanian } from '../../i18n/language';
import { HandoffDirective } from '../../shared/handoff.directive';
import { ActivatedRoute } from '@angular/router';
import { FitAction } from '../../shared/glisse/controls';
import {
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  OnInit,
  signal,
  ViewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { forkJoin, interval } from 'rxjs';
import { NzLayoutModule } from 'ng-zorro-antd/layout';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { AppMenuComponent } from '../../shared/components/app-menu/app-menu.component';
import { ActivityCalendarComponent } from '../../shared/components/activity-calendar/activity-calendar.component';
import { ActivityGoalsComponent } from '../../shared/components/activity-goals/activity-goals.component';
import { WorkoutService } from '../../core/services/workout.service';
import { RunningSessionService } from '../../core/services/running-session.service';
import { ProfileService } from '../../core/services/profile.service';
import {TrendStrip} from '../../shared/trend-strip';
import { AuthService } from '../../core/services/auth.service';
import { localDateKey } from '../../core/utils/weight-progress';
import { CircularDialogMotion } from '../../shared/components/circular-dialog-motion';
import { AchievementBadgeComponent } from '../../shared/components/achievement-badge/achievement-badge.component';
import { trainingProgress } from '../../core/utils/training-progress';

@Component({
  selector: 'app-progress',
  standalone: true,
  imports: [TrendStrip,
    HandoffDirective,
    FitAction,
    CommonModule,
    NzLayoutModule,
    NzIconModule,
    AppMenuComponent,
    ActivityCalendarComponent,
    ActivityGoalsComponent,
    AchievementBadgeComponent,
  ],
  templateUrl: './progress.component.html',
  styleUrl: './progress.component.scss',
})
export class ProgressComponent implements OnInit {
  private readonly workouts = inject(WorkoutService);
  private readonly runs = inject(RunningSessionService);
  private readonly profile = inject(ProfileService);
  private readonly auth = inject(AuthService);
  private readonly destroy = inject(DestroyRef);
  @ViewChild('achievementsLauncher') private achievementsLauncher!: FitAction;
  @ViewChild('achievementsDialog') private achievementsDialog!: ElementRef<HTMLDialogElement>;
  @ViewChild('achievementsBody') private achievementsBody!: ElementRef<HTMLElement>;
  private achievementsMotion?: CircularDialogMotion;
  readonly achievementsOpen = signal(false);
  readonly selectedBadge = signal<string | null>(null);
  readonly featuredBadge = computed(() => {
    const badges = this.summary().milestones;
    return badges.find(b => b.id === this.selectedBadge()) ??
      badges.filter(b => b.earned).sort((a,b) => b.earnedOn!.localeCompare(a.earnedOn!))[0] ??
      badges[0];
  });
  readonly earnedAchievements = computed(
    () => this.summary().milestones.filter((item) => item.earned).length,
  );
  constructor() {
    this.destroy.onDestroy(() => this.achievementsMotion?.destroy());
  }
  selectBadge(id: string) {
    this.selectedBadge.set(id);
    const scroll = this.achievementsBody.nativeElement.querySelector('.achievements-scroll');
    if (scroll && scroll.scrollTop > 0) scroll.scrollTo({
      top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  }
  async openAchievements(): Promise<void> {
    if (this.achievementsOpen()) return;
    this.achievementsMotion ??= new CircularDialogMotion(
      this.achievementsDialog.nativeElement,
      this.achievementsLauncher.button,
      this.achievementsBody.nativeElement,
    );
    this.selectedBadge.set(null);
    this.achievementsBody.nativeElement.querySelector('.achievements-scroll')?.scrollTo(0, 0);
    this.achievementsOpen.set(true);
    await this.achievementsMotion.open();
  }
  async closeAchievements(): Promise<void> {
    await this.achievementsMotion?.close();
    if (!this.achievementsDialog.nativeElement.open) this.achievementsOpen.set(false);
  }
  cancelAchievements(event: Event): void {
    event.preventDefault();
    void this.closeAchievements();
  }
  trapAchievementsFocus(event: KeyboardEvent): void {
    if (event.key !== 'Tab') return;
    const items = Array.from(
      this.achievementsDialog.nativeElement.querySelectorAll<HTMLElement>(
        'button:not([disabled]),a[href],input:not([disabled]),[tabindex]:not([tabindex="-1"])',
      ),
    ).filter((item) => item.getClientRects().length > 0);
    const first = items[0],
      last = items.at(-1);
    if (
      first &&
      last &&
      ((event.shiftKey && document.activeElement === first) ||
        (!event.shiftKey && document.activeElement === last))
    ) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
  }
  readonly today = signal(new Date());
  readonly initialDay = this.calendarDay(inject(ActivatedRoute).snapshot.queryParamMap.get('date'));
  readonly period = signal(new Date(this.initialDay.getFullYear(), this.initialDay.getMonth(), 1));
  readonly initialKey = localDateKey(this.initialDay);

  private calendarDay(key: string | null): Date {
    const day = new Date(key + 'T12:00:00');
    if (!key || !Number.isFinite(day.getTime()) || localDateKey(day) !== key ||
        day.getFullYear() < 1970 || key > localDateKey(this.today())) return this.today();
    return day;
  }
  readonly loading = signal(true);
  readonly error = signal('');
  readonly monthLabel = computed(() =>
    this.period().toLocaleDateString(romanian ? 'ro-RO' : 'en-GB', { month: 'long', year: 'numeric' }),
  );
  readonly summary = computed(() =>
    trainingProgress(this.workouts.workouts(), this.runs.sessions(), this.period(), this.today()),
  );
  readonly weeklySeries=computed(()=>this.summary().weeks.filter(w=>!w.upcoming).map(w=>({date:w.label,value:w.count,label:String(w.count)})));
  readonly weeklyGoal = this.profile.weeklyWorkoutGoal;
  readonly goalPercent = computed(() =>
    Math.min(100, (this.summary().weeklyWorkouts / this.weeklyGoal()) * 100),
  );
  ngOnInit(): void {
    this.load();
    interval(60_000)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe(() => {
        if (localDateKey() !== localDateKey(this.today())) this.today.set(new Date());
      });
  }
  load(): void {
    this.loading.set(true);
    this.error.set('');
    forkJoin([this.workouts.getWorkouts(), this.runs.getSessions()])
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: () => this.loading.set(false),
        error: () => {
          this.loading.set(false);
          this.error.set('Your activity couldn’t load. Please try again.');
        },
      });
  }
  logout(): void {
    this.auth.logout().subscribe();
  }
}
