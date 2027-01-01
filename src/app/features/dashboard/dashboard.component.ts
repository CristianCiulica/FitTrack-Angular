import { workoutArt } from '../../shared/workout-art';
import {effect, untracked} from '@angular/core';
import {trainingProgress} from '../../core/utils/training-progress';
import {AuthService} from '../../core/services/auth.service';
import {AchievementBadgeComponent} from '../../shared/components/achievement-badge/achievement-badge.component';
import {WaterTracker} from './water-tracker';
import { HandoffDirective } from '../../shared/handoff.directive';
import { DeviceStepsComponent } from './device-steps.component';
import { DiarySummaryComponent } from './diary-summary.component';
import { WeekCalendarComponent } from '../../shared/components/week-calendar/week-calendar.component';
import { CircularDialogMotion } from '../../shared/components/circular-dialog-motion';
import { FitAction } from '../../shared/glisse/controls';
import { isTimedCardioOnly, treadmillSeconds, timedSession } from '../../core/utils/timed-cardio';
import { indoorCardio } from '../../core/utils/indoor-cardio';
import { TrainingPlannerComponent } from '../training-planner/training-planner.component';
import { finalize } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivityGoalsComponent } from '../../shared/components/activity-goals/activity-goals.component';
import { DestroyRef, Component, ElementRef, OnInit, ViewChild, signal, computed, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { WorkoutService } from '../../core/services/workout.service';
import { ProfileService } from '../../core/services/profile.service';
import { RunningSessionService } from '../../core/services/running-session.service';
import { NzLayoutModule } from 'ng-zorro-antd/layout';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { Workout } from '../../core/models/workout.model';
import { isWorkoutSession, isStrengthWorkoutSession } from '../../core/utils/workout-kind';
import { workoutActivityCalories, workoutActivityMinutes } from '../../core/utils/workout-calories';
import { AppMenuComponent } from '../../shared/components/app-menu/app-menu.component';
import {
  ASSISTANT_OPTIONS,
  AssistantAnswers,
  AssistantOption,
  AssistantStep,
  MealRecommendation,
  createMealRecommendation,
} from './nutrition-assistant.data';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [WaterTracker,AchievementBadgeComponent,
    HandoffDirective,
    DiarySummaryComponent,
    DeviceStepsComponent,
    FitAction,
    CommonModule,
    TrainingPlannerComponent,
    ActivityGoalsComponent,
    RouterLink,
    NzLayoutModule,
    NzIconModule,
    AppMenuComponent,
    WeekCalendarComponent,
  ],
  templateUrl: './dashboard.component.html',
  styleUrls: ['./dashboard.component.scss', './nutrition-assistant.scss']
})
export class DashboardComponent implements OnInit {
  readonly workoutArt = workoutArt;
  @ViewChild('chatBody') private chatBody?: ElementRef<HTMLElement>;
  @ViewChild('assistantHeading') private assistantHeading?: ElementRef<HTMLElement>;
  @ViewChild('assistantTrigger') private assistantTrigger?: FitAction;
  @ViewChild('assistantDialog') private assistantDialog?: ElementRef<HTMLDialogElement>;
  @ViewChild('assistantSurface') private assistantSurface!: ElementRef<HTMLElement>;
  private assistantMotion?: CircularDialogMotion;
  private readonly destroy = inject(DestroyRef);
  private readonly profileService = inject(ProfileService);
  readonly avatar = this.profileService.avatar;
  recipeImage(title:string) {
    const i = [/overnight|oats/i,/egg|avocado/i,/smoothie/i,/chicken|rice/i,/salmon|fish/i,/wrap|turkey/i,/lentil|quinoa/i,/pasta|noodle/i,/yogurt|skyr/i].findIndex(x=>x.test(title));
    return 'images/dish-'+(i<0?6:i)+'.webp';
  }

  workouts = signal<Workout[]>([]);

  readonly assistantStepOrder: Exclude<AssistantStep, 'result'>[] = [
    'goal',
    'meal',
    'diet',
    'time',
    'budget',
  ];
  isChatOpen = signal(false);
  assistantStep = signal<AssistantStep>('goal');
  assistantAnswers = signal<Partial<AssistantAnswers>>({});
  assistantResult = signal<MealRecommendation | null>(null);

  readonly assistantCompleted = computed(() => {
    const step = this.assistantStep();
    return step === 'result' ? this.assistantStepOrder.length : this.assistantStepOrder.indexOf(step) + 1;
  });
  readonly assistantProgress = computed(() => Math.round(this.assistantCompleted() / this.assistantStepOrder.length * 100));

  assistantQuestion = computed(() => {
    switch (this.assistantStep()) {
      case 'goal': return { eyebrow: 'Goal', title: 'What’s your nutrition goal?', description: 'This helps set the portion size and protein target.' };
      case 'meal': return { eyebrow: 'Meal', title: 'What do you want to plan?', description: 'Pick breakfast, lunch, dinner or a snack.' };
      case 'diet': return { eyebrow: 'Diet', title: 'Any dietary preference?', description: 'The assistant will only use compatible meal ideas.' };
      case 'time': return { eyebrow: 'Preparation time', title: 'How much time do you have?', description: 'We will match the preparation style to your schedule.' };
      case 'budget': return { eyebrow: 'Budget', title: 'Choose your budget', description: 'Choose what you want to spend per serving.' };
      case 'result': return { eyebrow: 'Your meal', title: 'Meal recommendation', description: 'Chosen for your preferences.' };
    }
  });

  assistantOptions = computed<AssistantOption[]>(() => {
    const step = this.assistantStep();
    return step === 'result' ? [] : ASSISTANT_OPTIONS[step];
  });

  recentWorkouts = computed(() => [...this.workouts()].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5));

  private readonly runningSessionService = inject(RunningSessionService);
  readonly recoveredRunAvailable = signal(false);
  private readonly runningSessions = this.runningSessionService.sessions;

  readonly selectedDate = signal<Date>(new Date());

  toKey(date: Date): string {
    const m = `${date.getMonth() + 1}`.padStart(2, '0');
    const d = `${date.getDate()}`.padStart(2, '0');
    return `${date.getFullYear()}-${m}-${d}`;
  }

  readonly todayKey = this.toKey(new Date());
  readonly selectedDateKey = computed(() => this.toKey(this.selectedDate()));
  readonly trainingDates = computed(()=>new Set(this.workouts().filter(isWorkoutSession).map(w=>(w.date??'').slice(0,10))));
  readonly activityDates = computed(() => new Set([
    ...this.workouts().map(workout => (workout.date ?? '').slice(0, 10)),
    ...this.runningSessions().map(session => this.toKey(new Date(session.startedAt))),
  ]));

  trackWorkout(_index: number, workout: Workout) { return workout.id ?? workout; }

  selectCalendarDate(date: string) {
    this.selectedDate.set(new Date(date + 'T12:00:00'));
  }

  private readonly sessionsForDay = computed(() => {
    const key = this.toKey(this.selectedDate());
    return this.runningSessions().filter((s) => this.toKey(new Date(s.startedAt)) === key);
  });

  readonly stepsForDay = computed(() =>
    this.sessionsForDay().reduce((acc, s) => acc + (s.steps ?? 0), 0) + this.workoutsForDay().reduce((sum, w) => sum + (indoorCardio(w)?.steps ?? 0), 0),
  );

  private readonly workoutsForDay = computed(() => {
    const key = this.toKey(this.selectedDate());
    return this.workouts().filter((w) => isWorkoutSession(w) && (w.date ?? '').slice(0, 10) === key);
  });

  // caloriile estimate ale unui antrenament de forta, pe baza greutatii din profil
  workoutKcal(workout: Workout): number {
    return workoutActivityCalories(workout, this.profileService.weightKg());
  }

  isIndoorWorkout(workout: Workout): boolean { return !!indoorCardio(workout) || isTimedCardioOnly(workout); }
  workoutMeta(workout: Workout): string {
    const cardio = indoorCardio(workout);
    if (cardio) {
      const distance = cardio.distanceMeters / (this.profileService.units() === 'imperial' ? 1609.344 : 1000);
      return `${Math.round((workout.durationSeconds ?? 0) / 60)} min · ${distance.toFixed(2)} ${this.activityDistanceUnit().toLowerCase()}`;
    }
    if (isTimedCardioOnly(workout)) return `${Math.round(treadmillSeconds(workout) / 60)} min · ~${this.workoutKcal(workout)} kcal`;
    const count = workout.exercises.length + (timedSession(workout)?.treadmill.length ?? 0);
    return `${count} ${count === 1 ? 'exercise' : 'exercises'} · ~${this.workoutKcal(workout)} kcal`;
  }

  // arse = alergari + antrenamentele de forta din ziua selectata
  readonly burnedKcal = computed(() => {
    const runs = this.sessionsForDay().reduce((acc, s) => acc + (s.calories ?? 0), 0);
    const weight = this.profileService.weightKg();
    const workouts = this.workoutsForDay().reduce(
      (acc, w) => acc + workoutActivityCalories(w, weight),
      0,
    );
    return Math.round(runs + workouts);
  });

  // Activity goals are distinct from the nutritional calorie target.
  readonly moveGoal = this.profileService.moveGoal;
  readonly exerciseGoal = this.profileService.exerciseGoal;
  readonly exerciseByDay = computed(() => {
    const totals = new Map<string, number>();
    const add = (day: string, minutes: number) => totals.set(day, (totals.get(day) ?? 0) + minutes);
    for (const w of this.workouts()) {
      if (isWorkoutSession(w)) add((w.date ?? '').slice(0, 10), workoutActivityMinutes(w));
    }
    for (const run of this.runningSessions()) add(this.toKey(new Date(run.startedAt)), run.durationSeconds / 60);
    return totals;
  });
  readonly exerciseMinutes = computed(() => Math.round(this.exerciseByDay().get(this.selectedDateKey()) ?? 0));
  readonly activityWeekWorkouts = computed(() => {
    const start = new Date(this.selectedDate());
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
    const end = new Date(start);
    end.setDate(end.getDate() + 7);
    return this.workouts().filter(workout => {
      if (!isStrengthWorkoutSession(workout)) return false;
      const key = (workout.date ?? '').slice(0, 10);
      return key >= this.toKey(start) && key < this.toKey(end);
    }).length;
  });
  readonly activityDistance = computed(() => {
    const meters = this.sessionsForDay().reduce((sum, session) => sum + session.distanceMeters, 0) + this.workoutsForDay().reduce((sum,w) => sum + (indoorCardio(w)?.distanceMeters ?? 0),0);
    return meters / (this.profileService.units() === 'imperial' ? 1609.344 : 1000);
  });
  readonly activityDistanceUnit = computed(() => this.profileService.units() === 'imperial' ? 'MI' : 'KM');
  readonly activityRings = computed(() => [
    { name: 'Move', value: this.burnedKcal(), goal: this.moveGoal(), unit: 'KCAL', radius: 65, color: '#ff2d55', paint: 'url(#activity-move)', arrow: '→' },
    { name: 'Exercise', value: this.exerciseMinutes(), goal: this.exerciseGoal(), unit: 'MIN', radius: 48, color: '#a4f000', paint: 'url(#activity-exercise)', arrow: '→' },
    { name: 'Workouts', value: this.activityWeekWorkouts(), goal: this.weeklyGoal(), unit: 'THIS WEEK', radius: 31, color: '#00d9ed', paint: 'url(#activity-workouts)', arrow: '→' },
  ].map(ring => ({ ...ring, progress: Math.min(100, Math.max(0, ring.value / Math.max(1, ring.goal) * 100)) })));

  // tinta de antrenamente/saptamana aleasa la onboarding
  readonly weeklyGoal = computed(() => this.profileService.weeklyWorkoutGoal());
  toggleChat(): void {
    if (this.isChatOpen()) this.closeAssistant();
    else this.openAssistant();
  }

  private async openAssistant(): Promise<void> {
    const dialog = this.assistantDialog?.nativeElement;
    if (!dialog || !this.assistantTrigger || dialog.open) return;
    this.assistantMotion ??= new CircularDialogMotion(dialog, this.assistantTrigger.button, this.assistantSurface.nativeElement);
    this.isChatOpen.set(true);
    await this.assistantMotion.open();
    if (dialog.open && !this.assistantMotion.closing) this.scrollAssistantToTop();
  }

  closeAssistant(): void {
    void this.assistantMotion?.close();
  }

  onAssistantCancel(event: Event): void {
    event.preventDefault();
    this.closeAssistant();
  }

  trapAssistantTab(event: KeyboardEvent): void {
    if (event.key !== 'Tab') return;
    const dialog = this.assistantDialog?.nativeElement;
    if (!dialog) return;
    const buttons = Array.from(dialog.querySelectorAll<HTMLElement>(
      'button:not([disabled]), summary, a[href], input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
    )).filter(element => element.getClientRects().length > 0);
    const first = buttons[0];
    const last = buttons.at(-1);
    const active = dialog.ownerDocument.activeElement;
    if (first && last && ((event.shiftKey && active === first) || (!event.shiftKey && active === last))) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
  }

  onAssistantClosed(): void {
    this.isChatOpen.set(false);
  }

  chooseAssistantOption(value: string) {
    const step = this.assistantStep();
    if (step === 'result') return;

    this.assistantAnswers.update((answers) => ({ ...answers, [step]: value }));
  }

  readonly canAdvanceMeal = computed(() => {
    const step = this.assistantStep();
    return step !== 'result' && !!this.assistantAnswers()[step];
  });

  advanceMeal() {
    const step = this.assistantStep();
    if (step === 'result' || !this.canAdvanceMeal()) return;
    const currentIndex = this.assistantStepOrder.indexOf(step);

    if (currentIndex === this.assistantStepOrder.length - 1) {
      const completeAnswers = this.assistantAnswers() as AssistantAnswers;
      this.assistantResult.set(createMealRecommendation(completeAnswers));
      this.assistantStep.set('result');
    } else {
      this.assistantStep.set(this.assistantStepOrder[currentIndex + 1]);
    }
    this.scrollAssistantToTop();
  }

  isAssistantOptionSelected(value: string): boolean {
    const step = this.assistantStep();
    return step !== 'result' && this.assistantAnswers()[step] === value;
  }

  goBackAssistant() {
    const step = this.assistantStep();
    if (step === 'goal') return;

    if (step === 'result') {
      this.assistantStep.set('budget');
      this.assistantResult.set(null);
    } else {
      const currentIndex = this.assistantStepOrder.indexOf(step);
      this.assistantStep.set(this.assistantStepOrder[currentIndex - 1]);
    }
    this.scrollAssistantToTop();
  }

  resetAssistant() {
    this.assistantAnswers.set({});
    this.assistantResult.set(null);
    this.assistantStep.set('goal');
    this.scrollAssistantToTop();
  }

  showAnotherRecipe() {
    const answers = this.assistantAnswers() as AssistantAnswers;
    this.assistantResult.set(createMealRecommendation(answers));
    this.scrollAssistantToTop();
  }

  private scrollAssistantToTop() {
    setTimeout(() => {
      const chatBody = this.chatBody?.nativeElement;
      if (!chatBody || !this.isChatOpen()) return;
      chatBody.scrollTop = 0;

      this.assistantHeading?.nativeElement.focus({ preventScroll: true });
    });
  }

  constructor(
    private workoutService: WorkoutService
  ) {
    this.destroy.onDestroy(() => this.assistantMotion?.destroy());
  }

  readonly loadingWorkouts = signal(true);
  readonly loadingRuns = signal(true);
  readonly dialValue = signal(0);
  private readonly dialMotion = effect((cleanup) => {
    if (this.loadingRuns() || this.loadingWorkouts()) return;
    const target = this.burnedKcal();
    const from = untracked(this.dialValue);
    if (target === from || !window.matchMedia?.('(max-width:900px) and (prefers-reduced-motion:no-preference)').matches) {
      this.dialValue.set(target);
      return;
    }
    const start = performance.now();
    const tick = (time: number) => {
      const t = Math.max(0, Math.min(1, (time - start) / 320));
      this.dialValue.set(Math.round(target + (from - target) * (1 - t) ** 3));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    let frame = requestAnimationFrame(tick);
    cleanup(() => cancelAnimationFrame(frame));
  });

  private readonly badgeAuth=inject(AuthService);
  private readonly workoutsReady=signal(false);
  private readonly runsReady=signal(false);
  readonly unlock=signal<ReturnType<typeof trainingProgress>['milestones'][number]|null>(null);
  private readonly celebrate=effect(()=>{
    if(!this.workoutsReady()||!this.runsReady()||!this.badgeAuth.currentUserId)return;
    const earned=trainingProgress(this.workouts(),this.runningSessions(),new Date()).milestones.filter(m=>m.earned);
    const key='fittrack.medals.'+this.badgeAuth.currentUserId;
    try{
      const cached=localStorage.getItem(key);
      const known:string[]=JSON.parse(cached||'[]');
      const fresh=earned.find(m=>!known.includes(m.id));
      localStorage.setItem(key,JSON.stringify([...new Set([...known,...earned.map(m=>m.id)])]));
      if(cached&&fresh){
        this.unlock.set(fresh);
        const timer=setTimeout(()=>this.unlock.set(null),2400);
        this.destroy.onDestroy(()=>clearTimeout(timer));
      }
    }catch{}
  });
  ngOnInit() {
    this.recoveredRunAvailable.set(!!this.runningSessionService.recoverRun());
    this.workoutService.getWorkouts().pipe(
      takeUntilDestroyed(this.destroy),
      finalize(() => this.loadingWorkouts.set(false))
    ).subscribe({
      next: (data) => {
        this.workouts.set(data.filter(isWorkoutSession));
        this.workoutsReady.set(true);
        this.workoutService.workouts.set(data);
        this.workoutService.totalWorkouts.set(data.length);
      },
      error: (err) => console.warn('[dashboard] Failed to load workouts', err)
    });
    this.runningSessionService.getSessions().pipe(
      takeUntilDestroyed(this.destroy),
      finalize(() => this.loadingRuns.set(false))
    ).subscribe({
      next:()=>this.runsReady.set(true),
      error: (err) => console.warn('[dashboard] Failed to load running sessions', err)
    });
  }
}
