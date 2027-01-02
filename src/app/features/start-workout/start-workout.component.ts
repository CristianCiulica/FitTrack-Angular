import { WorkoutWakeLockDirective } from './workout-wake-lock.directive';
import { vibrate } from '../../core/utils/haptics';
import { ConfirmationService } from '../../shared/components/confirmation';
import { FitAction } from '../../shared/glisse/controls';
import { WorkoutRestPickerComponent } from './workout-rest-picker.component';
import { WorkoutLibraryComponent } from '../workout-library/workout-library.component';
import { WorkoutRoutine as Routine, orderRoutineExercises, isTreadmillExercise } from '../../core/models/workout-routine.model';
import { timedSessionNotes, estimateTreadmillCalories, TreadmillLog } from '../../core/utils/timed-cardio';
import { programSessionNotes } from '../../core/utils/program-records';
import { trainingRoutineDetails } from '../training-planner/training-plan-storage';
import { Subscription, firstValueFrom } from 'rxjs';
import { isWorkoutSession, personalWorkoutPlans } from '../../core/utils/workout-kind';
import { readWorkoutDraft, writeWorkoutDraft, clearWorkoutDraft } from '../../core/utils/workout-draft';
import { displayWeight, toCanonicalWeight, weightUnitLabel } from '../../core/utils/units';
import { previousExercises, PreviousExercise, exerciseKey, workoutVolume, durationLabel } from '../../core/utils/workout-history';
import { createWorkoutSummaryImage } from '../../core/utils/workout-share';
import { localDateKey } from '../../core/utils/weight-progress';
import { Component, ElementRef, ViewChild, HostListener, OnInit, OnDestroy, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink, ActivatedRoute } from '@angular/router';
import { NzLayoutModule } from 'ng-zorro-antd/layout';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzCardModule } from 'ng-zorro-antd/card';
import { NzProgressModule } from 'ng-zorro-antd/progress';
import { NzTagModule } from 'ng-zorro-antd/tag';
import { NzDrawerModule } from 'ng-zorro-antd/drawer';
import { NzMessageService } from 'ng-zorro-antd/message';
import { AuthService } from '../../core/services/auth.service';
import { WorkoutService } from '../../core/services/workout.service';
import { ProfileService } from '../../core/services/profile.service';
import { DropSetLog, MuscleGroup, Workout } from '../../core/models/workout.model';
import { estimateSessionCalories, estimateSessionMinutes } from '../../core/utils/workout-calories';
import { WorkoutModalComponent } from '../../shared/components/workout-modal/workout-modal.component';

const HOME_ROUTINES: Routine[] = [
  {
    name: 'Upper Home', category: 'Upper', restSeconds: 90,
    exercises: [
      { name: 'Pushups', sets: 3, reps: 8, repRange: '8–12', weight: 0, muscleGroup: 'Chest' },
      { name: 'Pullups / Rows', sets: 3, reps: 8, repRange: '8–12', weight: 0, muscleGroup: 'Back' },
      { name: 'Shoulder Press', sets: 3, reps: 8, repRange: '8–12', weight: 0, muscleGroup: 'Shoulders' },
      { name: 'Lateral Raises', sets: 3, reps: 12, repRange: '12–20', weight: 0, muscleGroup: 'Shoulders' },
      { name: 'Hammer Curls', sets: 2, reps: 10, repRange: '10–15', weight: 0, muscleGroup: 'Arms' },
      { name: 'Triceps Extensions Above Head', sets: 2, reps: 10, repRange: '10–15', weight: 0, muscleGroup: 'Arms' },
    ],
  },
  {
    name: 'Lower Home', category: 'Lower', restSeconds: 90,
    exercises: [
      { name: 'Wide Squats', sets: 4, reps: 8, repRange: '8–15', weight: 0, muscleGroup: 'Legs' },
      { name: 'Romanian Deadlift', sets: 4, reps: 8, repRange: '8–12', weight: 0, muscleGroup: 'Legs' },
      { name: 'Donkey Kickbacks (each leg)', sets: 3, reps: 10, repRange: '10–12 / leg', weight: 0, muscleGroup: 'Legs' },
      { name: 'Calf Raises', sets: 3, reps: 12, repRange: '12–20', weight: 0, muscleGroup: 'Legs' },
      { name: 'Plank', sets: 3, reps: 30, repRange: '30–60', repUnit: 'seconds', weight: 0, muscleGroup: 'Core' },
      { name: 'Leg Raises', sets: 3, reps: 20, weight: 0, muscleGroup: 'Core' },
    ],
  },
];

// General-purpose templates; users choose loads appropriate to their experience.
const isBodyweightAbs = (name: string) => /^(?:leg raises?|(?:abdominal )?crunch(?:es)?)$/i.test(name.trim());

const PREDEFINED_ROUTINES: Routine[] = [
  {
    name: 'Push Hypertrophy',
    category: 'Push',
    description: 'Chest, shoulders and triceps, finishing with machine chest flys.',
    restSeconds: 90,
    exercises: [
      { name: 'Incline Press Machine', sets: 4, reps: 12, weight: 0, muscleGroup: 'Chest' },
      { name: 'Lateral Raises', sets: 4, reps: 12, weight: 0, muscleGroup: 'Shoulders' },
      { name: 'Cable Fly Upper Chest', sets: 3, reps: 10, weight: 0, muscleGroup: 'Chest' },
      { name: 'Triceps Extensions', sets: 3, reps: 10, weight: 0, muscleGroup: 'Arms' },
      { name: 'Triceps Rope', sets: 3, reps: 10, weight: 0, muscleGroup: 'Arms' },
      { name: 'Machine Chest Flys', sets: 3, reps: 10, weight: 0, muscleGroup: 'Chest' },
    ],
  },
  {
    name: 'Pull Hypertrophy',
    category: 'Pull',
    description: 'Back, biceps, traps and rear delts with controlled hypertrophy rep ranges.',
    restSeconds: 90,
    exercises: [
      { name: 'Lat Pulldown Machine', sets: 4, reps: 8, repRange: '8–12', weight: 0, muscleGroup: 'Back' },
      { name: 'Chest Supported Machine Row', sets: 3, reps: 8, repRange: '8–12', weight: 0, muscleGroup: 'Back' },
      { name: 'Cable Biceps Curl', sets: 4, reps: 10, repRange: '10–12', weight: 0, muscleGroup: 'Arms' },
      { name: 'Hammer Curl', sets: 3, reps: 10, repRange: '10–15', weight: 0, muscleGroup: 'Arms' },
      { name: 'Barbell Shrugs', sets: 3, reps: 10, repRange: '10–15', weight: 0, muscleGroup: 'Back' },
      { name: 'Reverse Pec Deck', sets: 3, reps: 12, repRange: '12–20', weight: 0, muscleGroup: 'Shoulders' },
    ],
  },
  {
    name: 'LEGS',
    category: 'Legs',
    description: 'Your main gym leg session. Legs, calves and abs.',
    restSeconds: 90,
    exercises: [
      { name: 'Leg Press', sets: 4, reps: 10, weight: 0, muscleGroup: 'Legs' },
      { name: 'Calf Raises', sets: 4, reps: 15, weight: 0, muscleGroup: 'Legs' },
      { name: 'Leg Extension', sets: 4, reps: 12, weight: 0, muscleGroup: 'Legs' },
      { name: 'Hamstring Curl', sets: 3, reps: 12, weight: 0, muscleGroup: 'Legs' },
      { name: 'Abdominal Crunches', sets: 3, reps: 15, weight: 0, muscleGroup: 'Core' },
      { name: 'Leg Raises', sets: 3, reps: 15, weight: 0, muscleGroup: 'Core' },
      { name: 'Machine Calf Raise', sets: 3, reps: 12, weight: 0, muscleGroup: 'Legs' },
    ],
  },
];

import { NzModalModule } from 'ng-zorro-antd/modal';

@Component({
  selector: 'app-start-workout',
  standalone: true,
  imports: [
    FitAction,
    CommonModule,
    WorkoutLibraryComponent,
    WorkoutRestPickerComponent,
    WorkoutWakeLockDirective,
    RouterLink,
    NzLayoutModule,
    NzButtonModule,
    NzIconModule,
    NzCardModule,
    NzProgressModule,
    NzTagModule,
    NzDrawerModule,
    NzModalModule,
    WorkoutModalComponent,
  ],
  templateUrl: './start-workout.component.html',
  styleUrls: ['./start-workout.component.scss', './workout-live-layout.scss', './gym-plan.scss', './create-workout-action.scss', './treadmill-session.scss', './load-comparison.scss']
})
export class StartWorkoutComponent implements OnInit, OnDestroy {
  targetDate = signal<string>(localDateKey());

  state = signal<'setup' | 'active' | 'rest' | 'review' | 'finished'>('setup');

  routines = PREDEFINED_ROUTINES;
  readonly gymRoutines = PREDEFINED_ROUTINES;
  readonly gymTotalSets = this.gymRoutines.reduce((total, routine) => total + routine.exercises.reduce((sets, exercise) => sets + exercise.sets, 0), 0);
  gymPlanOpen = signal(false);
  readonly homeRoutines = HOME_ROUTINES;
  homePlanSelected = signal(false);
  readonly collectionRoutines = computed(() => this.homePlanSelected() ? this.homeRoutines : this.gymRoutines);
  readonly collectionTotalSets = computed(() => this.collectionRoutines().reduce((total, routine) => total + this.routineSets(routine), 0));
  personalRoutines = signal<Routine[]>([]);
  selectedRoutineKey = signal('predefined-0');
  modalVisible = signal(false);
  modalSaving = signal(false);
  deletingIds = signal<Set<string>>(new Set());
  completedSets = signal(0);
  saving = signal(false);
  currentRoutine = signal<Routine>({ name: 'Custom Workout', exercises: [] });

  currentExerciseIndex = signal(0);
  currentSetIndex = signal(1);

  // progressive overload: greutatea si repetarile setului curent + ce ai logat
  currentWeight = signal(0);
  readonly weightInputValid = signal(true);
  readonly repsInputValid = signal(true);
  readonly bodyweightActive = computed(() => isBodyweightAbs(this.currentExercise()?.name ?? '') && !this.currentExercise()?.repUnit);
  readonly setInputsValid = computed(() => (this.bodyweightActive() || this.weightInputValid()) && this.repsInputValid());
  readonly weightUnit = computed(() => weightUnitLabel(this.profileService.units?.() ?? 'metric'));
  readonly weightInput = computed(() => this.displayLoad(this.currentWeight()));
  displayLoad(kg: number): number { return displayWeight(kg, this.profileService.units?.() ?? 'metric'); }
  private sessionClientId = '';
  private draftInterval: ReturnType<typeof setInterval> | null = null;
  private warnedAboutStorage = false;
  currentReps = signal(0);
  readonly holdElapsedMs = signal(0);
  readonly holdRunning = signal(false);
  private holdAccumulatedMs = 0;
  private holdStartedAt = 0;
  private holdInterval: ReturnType<typeof setInterval> | null = null;
  readonly treadmillActive = computed(() => !!this.currentExercise() && isTreadmillExercise(this.currentExercise()!));
  readonly treadmillMinutes = computed(() => this.currentExercise()?.durationMinutes ?? 20);
  readonly treadmillInputValid = signal(true);
  readonly hasTreadmill = computed(() => this.currentRoutine().exercises.some(isTreadmillExercise));
  readonly cardioOnly = computed(() => this.currentRoutine().exercises.length > 0 && this.currentRoutine().exercises.every(isTreadmillExercise));
  readonly holdTargetSeconds = computed(() => this.treadmillActive() ? this.treadmillMinutes() * 60 : Math.max(1, Math.min(500, this.currentExercise()?.reps ?? 1)));
  profileWeightAvailable(): boolean { return !!this.profileService.weightKg(); }
  treadmillCalories(seconds: number): number { return estimateTreadmillCalories(seconds, this.treadmillBodyWeight()); }
  private treadmillBodyWeight(): number { return Math.min(300, Math.max(30, this.profileService.weightKg() || 75)); }
  updateTreadmillMinutes(value: string) {
    const minutes = Number(value);
    const valid = value.trim() !== '' && Number.isInteger(minutes) && minutes >= 1 && minutes <= 120;
    this.treadmillInputValid.set(valid);
    if (!valid || this.holdRunning() || this.holdElapsedMs() > 0) return;
    const index = this.currentExerciseIndex();
    this.currentRoutine.update(r => ({...r, exercises: r.exercises.map((e, i) => i === index ? {...e, durationMinutes: minutes} : e)}));
    this.checkpointWorkout();
  }
  private treadmillLogs(): TreadmillLog[] {
    return this.currentRoutine().exercises.flatMap((e, i) => {
      const seconds = this.loggedReps[i]?.[0];
      return isTreadmillExercise(e) && seconds != null && seconds > 0 ? [{exerciseIndex: i, seconds, targetSeconds: (e.durationMinutes ?? 20) * 60, weightKg: this.treadmillBodyWeight()}] : [];
    });
  }
  private sessionComplete(): boolean {
    return this.completedSets() === this.totalSets() && this.treadmillLogs().every(t => t.seconds >= t.targetSeconds);
  }
  readonly holdRemainingSeconds = computed(() => Math.max(0, Math.ceil(this.holdTargetSeconds() - this.holdElapsedMs() / 1000)));
  readonly holdClock = computed(() => {
    const seconds = this.holdRemainingSeconds();
    return `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`;
  });
  readonly holdProgress = computed(() => Math.min(100, this.holdElapsedMs() / (this.holdTargetSeconds() * 10)));
  private loggedWeights: (number | null)[][] = [];
  readonly activeDrop = signal(false);
  private loggedDrops: DropSetLog[][] = [];
  readonly supportsDropSet = computed(() => {
    const ex = this.currentExercise();
    return !!ex && !ex.repUnit && !this.treadmillActive() &&
      /(?:\btriceps?\b.*\bpush[ -]?down\b|\blateral\s+raises?\b)/i.test(ex.name);
  });
  readonly dropInputValid = computed(() => !this.activeDrop() ||
    (this.currentReps() > 0 && this.currentWeight() < (this.loggedWeights[this.currentExerciseIndex()]?.[this.currentSetIndex() - 1] ?? 0)));
  startDropSet(): void {
    if (this.state() !== 'active' || !this.supportsDropSet() || this.activeDrop() || !this.setInputsValid() || this.currentWeight() <= 0 || this.currentReps() < 1) return;
    const i = this.currentExerciseIndex(), set = this.currentSetIndex() - 1;
    this.loggedWeights[i][set] = this.currentWeight();
    this.loggedReps[i][set] = this.currentReps();
    this.loggedDrops[i] = this.loggedDrops[i].filter(d => d.setIndex !== set);
    const suggestion = Math.floor(this.currentWeight() * .75 * 2) / 2;
    this.currentWeight.set(suggestion);
    this.activeDrop.set(true);
    this.inputsTouched = true;
    this.updateCompletedSets();
    this.checkpointWorkout();
  }
  private loggedReps: (number | null)[][] = [];
  private previousByExercise = signal(new Map<string, PreviousExercise>());
  private historyWorkouts: Workout[] = [];
  private sessionStartedAt = 0;
  private sessionEndedAt: number | null = null;
  private sessionGeneration = 0;
  private readonly reads = new Subscription();
  private inputsTouched = false;
  readonly historyLoading = signal(false);
  readonly historyUnavailable = signal(false);
  readonly previousSetData = computed(() => {
    const exercise = this.currentExercise();
    const previous = exercise ? this.previousByExercise().get(exerciseKey(exercise.name)) : undefined;
    if (!previous) return null;
    const index = Math.min(this.currentSetIndex() - 1, previous.pairs.length - 1);
    return {...previous.pairs[index], date: previous.date, set: index + 1};
  });
  readonly currentLoadChange = computed(() => {
    const exercise = this.currentExercise();
    if (!exercise || exercise.repUnit || this.bodyweightActive() || this.treadmillActive() || this.activeDrop() || !this.weightInputValid()) return null;
    return this.weightChange(exercise.name, this.currentSetIndex() - 1, this.currentWeight());
  });

  private weightChange(name: string, setIndex: number, weight: number): {delta: number; date: string} | null {
    const previous = this.previousByExercise().get(exerciseKey(name));
    const pair = previous?.pairs[setIndex];
    if (!pair) return null;
    // Compare displayed loads so rounding never produces a green/red zero.
    return {delta: Math.round((this.displayLoad(weight) - this.displayLoad(pair.weight)) * 10) / 10, date: previous!.date};
  }

  private completedLoadChanges(exerciseIndex: number) {
    const exercise = this.currentRoutine().exercises[exerciseIndex];
    if (exercise.repUnit || isTreadmillExercise(exercise) || isBodyweightAbs(exercise.name)) return [];
    return this.loggedWeights[exerciseIndex].flatMap((weight, index) => {
      const change = weight == null ? null : this.weightChange(exercise.name, index, weight);
      return change ? [{set: index + 1, ...change}] : [];
    });
  }
  readonly lastTimeWeight = computed(() => this.previousSetData()?.weight ?? null);
  readonly lastTimeReps = computed(() => this.previousSetData()?.reps ?? null);
  readonly volumeRecord = signal(false);
  finishedVolume = signal(0);
  finishedDelta = signal<number | null>(null);
  finishedDuration = signal(0);
  finishedPrevious = signal<Workout | null>(null);
  readonly summaryPage = signal(0);
  readonly pageSize = signal(5);
  readonly summaryPages = computed(() => Math.ceil(this.finishedExercises().length / this.pageSize()));
  private summaryObserver?: ResizeObserver;
  @ViewChild('exerciseRows')
  set exerciseRows(rows: ElementRef<HTMLElement> | undefined) {
    this.summaryObserver?.disconnect();
    if (!rows || typeof ResizeObserver === 'undefined') return;
    this.summaryObserver = new ResizeObserver(([entry]) => {
      const size = Math.max(1, Math.floor(entry.contentRect.height / 44));
      this.pageSize.set(size);
      this.summaryPage.update(page => Math.max(0, Math.min(page, this.summaryPages() - 1)));
    });
    this.summaryObserver.observe(rows.nativeElement);
  }
  finishedExercises = signal<{name:string;sets:number;volume:number;seconds?:number;loadChanges:{set:number;delta:number;date:string}[]}[]>([]);
  private readonly pendingSavedId = signal<string | null>(null);
  readonly savedLocally = computed(() => {
    const id = this.pendingSavedId();
    return !!id && this.workoutService.workouts().some(workout => workout.id === id);
  });
  exporting = signal(false);
  summaryImage = signal<string | null>(null);
  readonly durationLabel = durationLabel;
  readonly finishedClock = computed(() => {
    const seconds = this.finishedDuration();
    return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
  });

  // The log arrays are updated in place. Rebuild the view only when the session
  // changes, never on a clock tick. Keep skipped indices for drop-set parents.
  private readonly logVersion = signal(0);
  readonly sessionLog = computed(() => {
    this.logVersion();
    return this.currentRoutine().exercises.map((ex, index) => {
      const sets = (this.loggedWeights[index] ?? []).map((weight, set) => ({
        number: set + 1,
        weight,
        reps: this.loggedReps[index]?.[set] ?? null,
        drop: this.loggedDrops[index]?.find(d => d.setIndex === set),
      }));
      return {
        name: ex.name, timed: ex.repUnit === 'seconds' || isTreadmillExercise(ex),
        sets, count: sets.filter(set => set.weight !== null).length,
      };
    });
  });
  readonly lastWorkingSet = computed(() => {
    if (this.activeDrop() || this.treadmillActive() || this.currentExercise()?.repUnit === 'seconds') return null;
    const sets = this.sessionLog()[this.currentExerciseIndex()]?.sets;
    const last = sets?.slice(0, this.currentSetIndex() - 1).reverse().find(set => set.weight != null);
    return last?.weight != null && last.reps != null
      ? {number:last.number, weight:last.weight, reps:last.reps} : null;
  });

  loggedExerciseCount(): number {
    return this.loggedWeights.filter(sets => sets.some(weight => weight != null)).length;
  }

  @ViewChild(WorkoutRestPickerComponent, { static: true }) restPicker!: WorkoutRestPickerComponent;
  private uniformRest = false;
  restTimeTarget = signal(90);
  restTimeRemaining = signal(90);
  readonly confirmedSet = signal(false);
  private readonly restSpan = signal(0);
  readonly restOffset = computed(() => 100 - Math.min(100, 100 * this.restTimeRemaining() /
    Math.max(1, this.restSpan() || this.exerciseRestSeconds())));
  restClock = computed(() => `${Math.floor(this.restTimeRemaining() / 60)}:${String(this.restTimeRemaining() % 60).padStart(2, '0')}`);
  private timerInterval: ReturnType<typeof setInterval> | null = null;
  private restDeadline = 0;

  workoutInProgress = computed(() =>
    this.state() === 'active' || this.state() === 'rest' || this.state() === 'review',
  );

  currentExercise = computed(() => {
    const ex = this.currentRoutine().exercises;
    const idx = this.currentExerciseIndex();
    if (idx < ex.length) return ex[idx];
    return null;
  });

  // filtre pe categorii, in stilul referintei (All / Push / Pull / ...)
  routineFilter = signal<string>('All');
  readonly routineFilters = ['All', ...Array.from(new Set(PREDEFINED_ROUTINES.map((r) => r.category!)))]

  filteredPredefined = computed(() => {
    const filter = this.routineFilter();
    return this.routines
      .map((routine, index) => ({ routine, index }))
      .filter(({ routine }) => filter === 'All' || routine.category === filter);
  });

  routineKcal(routine: Routine): number {
    return estimateSessionCalories(routine.exercises, this.profileService.weightKg());
  }

  finishedCalories(): number {
    const strengthSets = this.currentRoutine().exercises.reduce((sum, e, i) => sum + (isTreadmillExercise(e) ? 0 : this.loggedWeights[i]?.filter(v => v !== null).length ?? 0), 0);
    return estimateSessionCalories([{sets: strengthSets}], this.profileService.weightKg()) + this.treadmillLogs().reduce((sum, t) => sum + estimateTreadmillCalories(t.seconds, t.weightKg), 0);
  }

  routineMinutes(routine: Routine): number {
    return estimateSessionMinutes(routine.exercises);
  }

  // grupele musculare lucrate, pentru textul de pe card (ex. "Legs / Chest / Back")
  muscleSummary(routine: Routine): string {
    const groups = Array.from(new Set(routine.exercises.map((e) => e.muscleGroup)));
    return groups.slice(0, 3).join(' / ');
  }

  // tonuri alternante pentru cardurile din plan
  cardTone(index: number): string {
    return ['blue', 'purple', 'cyan', 'green'][index % 4];
  }

  progressPercent = computed(() => {
    const totalSets = this.currentRoutine().exercises.reduce((acc, ex) => acc + ex.sets, 0);
    if (totalSets === 0) return 0;

    return Math.round((this.completedSets() / totalSets) * 100);
  });

  constructor(
    private authService: AuthService,
    private workoutService: WorkoutService,
    private profileService: ProfileService,
    private message: NzMessageService,
    private route: ActivatedRoute,
    private modalService: ConfirmationService,
  ) {}

  trackPersonalRoutine(_index: number, routine: { id?: string }) { return routine.id ?? routine; }
  trackPredefined(_index: number, item: { index: number }) { return item.index; }


  ngOnInit() {
    this.reads.add(this.route.queryParams.subscribe(params => {
      if (params['date']) {
        this.targetDate.set(params['date']);
      }
    }));

    this.selectRoutine(this.routines[0], 'predefined-0');
    this.loadPersonalRoutines();
    this.restoreWorkout();
    this.reads.add(this.route.queryParams.subscribe(params => {
      if (params['plan'] === 'push-pull-legs') this.openGymPlan();
    }));
  }

  private previousBodyOverflow: string | null = null;

  private unlockPageScroll(): void {
    if (this.previousBodyOverflow === null) return;
    document.body.style.overflow = this.previousBodyOverflow;
    this.previousBodyOverflow = null;
  }

  ngOnDestroy() {
    this.summaryObserver?.disconnect();
    this.componentDestroyed = true;
    this.stopSaveAnimation();
    this.checkpointWorkout();
    if (this.draftInterval) clearInterval(this.draftInterval);
    this.unlockPageScroll();
    this.reads.unsubscribe();
    this.stopTimer();
    this.sessionGeneration++;
  }

  logout() {
    if (this.workoutInProgress()) {
      this.message.warning('Stop the current workout before logging out.');
      return;
    }
    this.authService.logout().subscribe();
  }

  selectRoutine(routine: Routine, key: string, preserveOrder = false) {
    this.selectedRoutineKey.set(key);
    this.restTimeTarget.set(routine.restSeconds ?? 90);
    const exercises = routine.exercises.map(exercise => ({
        ...exercise,
        // Older saved routines allowed fractional/out-of-range set counts.
        sets: isTreadmillExercise(exercise) ? 1 : Math.max(1, Math.min(50, Math.floor(Number(exercise.sets) || 1))),
        ...(isTreadmillExercise(exercise) ? {activity: 'treadmill' as const, durationMinutes: Math.min(120, Math.max(1, Math.round(exercise.durationMinutes ?? 20)))} : {}),
      }));
    this.currentRoutine.set({ ...routine, exercises: preserveOrder ? exercises : orderRoutineExercises(exercises) });
  }

  blockNavigation(event: Event) {
    if (!this.workoutInProgress()) return;
    event.preventDefault();
    event.stopPropagation();
    this.message.warning('Stop the current workout before changing sections.');
  }

  canLeaveWorkout(): boolean {
    if (!this.workoutInProgress()) return true;
    this.requestWorkoutExit();
    return false;
  }

  @HostListener('window:beforeunload', ['$event'])
  preventBrowserExit(event: BeforeUnloadEvent): void {
    if (!this.workoutInProgress()) return;
    event.preventDefault();
    event.returnValue = '';
  }

  openAddWorkout() {
    this.modalVisible.set(true);
  }

  onModalSave(workout: Partial<Workout>) {
    if (this.modalSaving()) return;
    this.modalSaving.set(true);
    this.workoutService.addWorkout({
      userId: this.authService.currentUserId,
      name: workout.name || 'My workout',
      date: workout.date || this.targetDate(),
      notes: workout.notes ?? '',
      exercises: workout.exercises || [],
      isPredefined: false,
      kind: 'routine',
    }).subscribe({
      next: saved => {
        this.modalSaving.set(false);
        if (!this.workoutService.isDurablySaved(saved)) {
          this.message.error('Could not save the workout. Storage is unavailable; reconnect and retry.');
          return;
        }
        this.modalVisible.set(false);
        this.loadPersonalRoutines();
        this.message.success(saved.id?.startsWith('w_') ? 'Saved on this device. Syncs when you reconnect.' : 'Workout saved successfully.');
      },
      error: () => { this.modalSaving.set(false); this.message.error('Failed to save workout.'); }
    });
  }

  confirmDeleteWorkout(id?: string): void {
    if (!id) return;
    this.modalService.confirm({
      nzTitle: 'Remove this session?',
      nzContent: 'The template will be removed from your library. Completed workouts stay in History.',
      nzOkText: 'Delete', nzCancelText: 'Keep workout', nzOkDanger: true,
      nzOnOk: () => this.deleteWorkout(id),
    });
  }

  @HostListener('window:fittrack-workout-back')
  requestWorkoutExit(): void {
    if (!this.workoutInProgress() || this.saving() || document.querySelector('.app-confirmation')) return;
    this.confirmStopWorkout();
  }

  confirmStopWorkout(): void {
    if (this.saving()) return;
    this.modalService.confirm({
      nzTitle: 'End this workout?', nzCloseOnNavigation: false,
      nzContent: this.completedSets() ? `You have ${this.completedSets()} unsaved ${this.completedSets() === 1 ? 'set' : 'sets'}. Finish and save to keep them, or discard the workout.` : 'You can keep training or discard this workout.',
      stats: [{label: 'Sets', value: String(this.completedSets())}, {label: 'Time', value: this.elapsedClock()}],
      secondaryText: this.completedSets() ? 'Finish & save' : undefined,
      onSecondary: () => { this.state.set('review'); this.finishWorkout(); },
      nzOkText: 'Discard workout', nzCancelText: 'Keep training', nzOkDanger: true,
      nzOnOk: () => this.cancelWorkout(),
    });
  }

  async deleteWorkout(id: string | undefined): Promise<boolean> {
    if (!id || this.deletingIds().has(id)) return false;
    this.deletingIds.update(ids => new Set(ids).add(id));
    try {
      await firstValueFrom(this.workoutService.deleteRoutine(id));
      if (this.componentDestroyed) return true;
      this.personalRoutines.update(routines => routines.filter(routine => routine.id !== id));
      if (this.selectedRoutineKey() === 'personal-' + id) {
        this.selectRoutine(this.routines[0], 'predefined-0');
      }
      this.loadPersonalRoutines();
      return true;
    } catch {
      if (!this.componentDestroyed) this.message.error('Could not remove this session. Please try again.');
      return false;
    } finally {
      this.deletingIds.update(ids => { const next = new Set(ids); next.delete(id); return next; });
    }
  }

  onModalCancel() {
    this.modalVisible.set(false);
  }

  openGymPlan(): void {
    if (!this.workoutInProgress()) {
      this.homePlanSelected.set(false);
      this.gymPlanOpen.set(true);
    }
  }

  openHomePlan(): void {
    if (!this.workoutInProgress()) {
      this.homePlanSelected.set(true);
      this.gymPlanOpen.set(true);
    }
  }

  startFromGymPlan(routine: Routine): void {
    if (this.workoutInProgress() || !this.collectionRoutines().includes(routine)) return;
    this.gymPlanOpen.set(false);
    this.selectRoutine(routine, `${this.homePlanSelected() ? 'home-upper-lower' : 'gym-ppl'}-${routine.name.toLowerCase()}`);
    this.restPicker.open();
  }

  routineSets(routine: Routine): number {
    return routine.exercises.reduce((total, exercise) => total + exercise.sets, 0);
  }

  private launchedPlanRoutine: string | null = null;
  private componentDestroyed = false;

  private loadPersonalRoutines() {
    this.reads.add(this.workoutService.getWorkouts().subscribe((workouts) => {
      this.personalRoutines.set(personalWorkoutPlans(workouts).map((workout) => {
        const details = trainingRoutineDetails(workout);
        return {
          id: workout.id,
          clientId: workout.clientId,
          name: workout.name,
          exercises: workout.exercises.map((exercise, index) => ({
            name: exercise.exerciseName,
            muscleGroup: exercise.muscleGroup,
            sets: exercise.sets,
            reps: exercise.reps,
            repUnit: exercise.repUnit,
            weight: exercise.weight,
            ...(details?.[index] ?? {}),
          })),
        };
      }));
      // Let recovery restore an unfinished workout before applying a launch link.
      queueMicrotask(() => {
        const requested = this.route.snapshot?.queryParamMap.get('routine');
        if (this.componentDestroyed || !requested || this.launchedPlanRoutine === requested || this.workoutInProgress()) return;
        const routine = this.personalRoutines().find(item => item.clientId === requested || item.id === requested);
        if (!routine) return;
        this.launchedPlanRoutine = requested;
        this.selectRoutine(routine, 'personal-' + routine.id);
        this.restPicker.open();
      });
    }));
  }

  exerciseRestSeconds(): number {
    return this.uniformRest ? this.restTimeTarget() : (this.currentExercise()?.restSeconds ?? this.restTimeTarget());
  }

  startLibraryRoutine(event: { routine: Routine; key: string }): void {
    if (this.workoutInProgress()) return;
    this.selectRoutine(event.routine, event.key);
    this.restPicker.open();
  }

  startWorkout(restSeconds = 60) {
    if (this.currentRoutine().exercises.length === 0) return;
    this.restTimeTarget.set(restSeconds);
    this.uniformRest = true;
    this.previousBodyOverflow ??= document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    this.currentExerciseIndex.set(0);
    this.currentSetIndex.set(1);
    this.stopTimer();
    this.completedSets.set(0);
    this.activeDrop.set(false);
    this.loggedDrops = this.currentRoutine().exercises.map(() => []);
    this.loggedWeights = this.currentRoutine().exercises.map(ex => Array(ex.sets).fill(null));
    this.loggedReps = this.currentRoutine().exercises.map(ex => Array(ex.sets).fill(null));
    this.logVersion.update(version => version + 1);
    this.sessionStartedAt = Date.now();
    this.sessionClientId = 'w_' + crypto.randomUUID();
    this.sessionEndedAt = null;
    this.inputsTouched = false;
    this.pendingSavedId.set(null);
    this.state.set('active');
    this.loadLastWeights();
    this.syncCurrentWeight();
    this.syncCurrentReps();
    this.weightInputValid.set(true); this.repsInputValid.set(true);
    this.startCheckpoints();
  }

  private loadLastWeights() {
    const generation = ++this.sessionGeneration;
    this.previousByExercise.set(new Map()); this.historyWorkouts = [];
    this.historyLoading.set(true); this.historyUnavailable.set(false);
    this.reads.add(this.workoutService.getWorkouts().subscribe({
      next: workouts => {
        if (generation !== this.sessionGeneration) return;
        this.historyLoading.set(false);
        const sorted = [...workouts].filter(w => isWorkoutSession(w) && w.date.slice(0,10) <= this.targetDate())
          .sort((a,b) => b.date.localeCompare(a.date) || new Date(b.createdAt ?? 0).getTime() - new Date(a.createdAt ?? 0).getTime());
        this.historyWorkouts = sorted;
        this.previousByExercise.set(previousExercises(sorted, this.targetDate()));
        if (this.workoutInProgress() && !this.inputsTouched) { this.syncCurrentWeight(); this.syncCurrentReps(); }
      },
      error: () => { if (generation === this.sessionGeneration) { this.historyLoading.set(false); this.historyUnavailable.set(true); } },
    }));
  }

  // greutatea propusa pentru setul curent:
  // ultimul set logat in aceasta sesiune > ultima greutate din istoric > planul
  private syncCurrentWeight() {
    if (this.bodyweightActive()) { this.currentWeight.set(0); return; }
    const exIdx = this.currentExerciseIndex();
    const logged = this.loggedWeights[exIdx];
    const saved = logged?.[this.currentSetIndex() - 1];
    const previous = logged?.slice(0, this.currentSetIndex() - 1).filter((value): value is number => value !== null).at(-1);
    if (saved != null) {
      this.currentWeight.set(saved);
      return;
    }
    const ex = this.currentExercise();
    const lastTime = this.previousSetData()?.weight;
    if (ex && (ex.repUnit === 'seconds' || isTreadmillExercise(ex))) { this.currentWeight.set(0); return; }
    const planned = ex?.weight ?? 0;
    this.currentWeight.set(lastTime ?? previous ?? planned);
  }

  usePreviousValues(weight: number, reps: number): void {
    this.inputsTouched = true;
    this.currentWeight.set(this.bodyweightActive() ? 0 : weight); this.currentReps.set(reps);
    this.weightInputValid.set(true); this.repsInputValid.set(true);
    this.checkpointWorkout();
  }

  adjustWeight(delta: number) {
    this.weightInputValid.set(true);
    this.inputsTouched = true;
    const step = this.profileService.units?.() === 'imperial' ? toCanonicalWeight(delta, 'imperial') : delta;
    this.currentWeight.set(Math.min(1000, Math.max(0, Math.round((this.currentWeight() + step) * 10) / 10)));
    this.checkpointWorkout();
  }

  onWeightInput(value: string) {
    this.inputsTouched = true;
    const parsed = toCanonicalWeight(parseFloat(value), this.profileService.units?.() ?? 'metric');
    this.weightInputValid.set(value.trim() !== '' && Number.isFinite(parsed) && parsed >= 0 && parsed <= 1000);
    if (!isNaN(parsed) && parsed >= 0 && parsed <= 1000) {
      this.currentWeight.set(Math.round(parsed * 10) / 10);
      this.checkpointWorkout();
    }
  }

  // repetarile propuse pentru setul curent:
  // ultimul set logat in aceasta sesiune > cate ai facut data trecuta > planul
  private syncCurrentReps() {
    if (this.treadmillActive()) {
      this.stopHoldTimer();
      const seconds = this.loggedReps[this.currentExerciseIndex()]?.[0] ?? 0;
      this.holdAccumulatedMs = seconds * 1000; this.holdElapsedMs.set(seconds * 1000); this.currentReps.set(seconds);
      this.treadmillInputValid.set(true);
      return;
    }
    if (this.currentExercise()?.repUnit === 'seconds') {
      this.resetHoldTimer();
      return;
    }
    this.holdAccumulatedMs = 0; this.holdElapsedMs.set(0);
    const exIdx = this.currentExerciseIndex();
    const logged = this.loggedReps[exIdx];
    const saved = logged?.[this.currentSetIndex() - 1];
    const previous = logged?.slice(0, this.currentSetIndex() - 1).filter((value): value is number => value !== null).at(-1);
    if (saved != null) {
      this.currentReps.set(saved);
      return;
    }
    const ex = this.currentExercise();
    const lastTime = this.previousSetData()?.reps;
    this.currentReps.set(lastTime ?? previous ?? ex?.reps ?? 0);
  }

  adjustReps(delta: number) {
    this.repsInputValid.set(true);
    this.inputsTouched = true;
    this.currentReps.set(Math.min(500, Math.max(0, Math.round(this.currentReps() + delta))));
    this.checkpointWorkout();
  }

  onRepsInput(value: string) {
    this.inputsTouched = true;
    const parsed = Number(value);
    this.repsInputValid.set(value.trim() !== '' && Number.isInteger(parsed) && parsed >= 0 && parsed <= 500);
    if (this.repsInputValid()) {
      this.currentReps.set(parsed);
      this.checkpointWorkout();
    }
  }

  readonly totalSets = computed(() => this.currentRoutine().exercises.reduce((total, ex) => total + ex.sets, 0));
  readonly canGoBack = computed(() => this.state() === 'rest' || this.state() === 'review' || this.currentExerciseIndex() > 0 || this.currentSetIndex() > 1);

  toggleHoldTimer() {
    if (this.state() !== 'active' || (!this.treadmillActive() && this.currentExercise()?.repUnit !== 'seconds') || (this.treadmillActive() && !this.treadmillInputValid())) return;
    this.inputsTouched = true;
    if (this.holdRunning()) {
      this.stopHoldTimer();
      if (this.holdRemainingSeconds() === 0) this.finishSet();
      return;
    }
    this.holdStartedAt = Date.now();
    this.holdRunning.set(true);
    this.holdInterval = setInterval(() => this.updateHoldTimer(), 250);
  }

  resetHoldTimer() {
    this.stopHoldTimer();
    this.holdAccumulatedMs = 0;
    this.holdElapsedMs.set(0);
    if (this.currentExercise()?.repUnit === 'seconds' || this.treadmillActive()) this.currentReps.set(0);
    if (this.treadmillActive()) {
      this.loggedWeights[this.currentExerciseIndex()][0] = null;
      this.loggedReps[this.currentExerciseIndex()][0] = null;
      this.updateCompletedSets();
      this.checkpointWorkout();
    }
  }

  private sampleHoldTimer() {
    const elapsed = this.holdAccumulatedMs + (this.holdRunning() ? Math.max(0, Date.now() - this.holdStartedAt) : 0);
    const bounded = Math.min(this.holdTargetSeconds() * 1000, elapsed);
    this.holdElapsedMs.set(bounded);
    this.currentReps.set(Math.floor(bounded / 1000));
  }

  private stopHoldTimer() {
    if (this.holdRunning()) this.sampleHoldTimer();
    if (this.holdInterval !== null) clearInterval(this.holdInterval);
    this.holdInterval = null;
    this.holdAccumulatedMs = this.holdElapsedMs();
    this.holdRunning.set(false);
  }

  updateHoldTimer() {
    if (this.state() !== 'active' || !this.holdRunning()) return;
    this.sampleHoldTimer();
    if (this.holdRemainingSeconds() === 0) {
      const wasTreadmill = this.treadmillActive();
      const completedAt = this.holdStartedAt + this.holdTargetSeconds() * 1000 - this.holdAccumulatedMs;
      this.finishSet();
      if (wasTreadmill) return;
      // Preserve elapsed rest if the browser suspended timer callbacks.
      this.restDeadline = completedAt + this.exerciseRestSeconds() * 1000;
      this.updateRestTime();
    }
  }

  finishSet() {
    if (this.bodyweightActive()) this.currentWeight.set(0);
    if (this.state() !== 'active' || !this.setInputsValid() || !this.dropInputValid()) return;
    if (this.currentExercise()?.repUnit === 'seconds' || this.treadmillActive()) {
      this.stopHoldTimer();
      if (this.currentReps() < 1) return;
    }
    this.stopTimer();
    const exIdx = this.currentExerciseIndex();
    const setIdx = this.currentSetIndex() - 1;
    if (this.activeDrop()) {
      this.loggedDrops[exIdx] = [...this.loggedDrops[exIdx].filter(d => d.setIndex !== setIdx),
        {setIndex: setIdx, weight: this.currentWeight(), reps: this.currentReps()}];
      this.activeDrop.set(false);
    } else {
      this.loggedWeights[exIdx][setIdx] = this.currentWeight();
      this.loggedReps[exIdx][setIdx] = this.currentReps();
      this.loggedDrops[exIdx] = this.loggedDrops[exIdx].filter(d => d.setIndex !== setIdx || d.weight < this.currentWeight());
    }
    this.updateCompletedSets();
    vibrate('confirm');
    if (this.treadmillActive()) { this.advanceSet(); return; }
    this.beginSetRest(true);
  }

  private beginSetRest(confirmed = false): void {
    this.confirmedSet.set(confirmed);
    this.restSpan.set(this.exerciseRestSeconds());
    this.state.set('rest');
    this.restTimeRemaining.set(this.exerciseRestSeconds());
    this.restDeadline = Date.now() + this.exerciseRestSeconds() * 1000;
    this.timerInterval = setInterval(() => this.updateRestTime(), 1000);
    this.checkpointWorkout();
  }

  @HostListener('document:visibilitychange')
  updateRestTime() {
    this.updateHoldTimer();
    if (this.state() !== 'rest') return;
    const remaining = Math.max(0, Math.ceil((this.restDeadline - Date.now()) / 1000));
    this.restTimeRemaining.set(remaining);
    if (remaining === 0) {
      this.skipRest();
      vibrate('restComplete');
    }
  }

  previousSet() {
    this.weightInputValid.set(true); this.repsInputValid.set(true);
    if ((!this.canGoBack() && !this.activeDrop()) || !this.workoutInProgress()) return;
    const wasDrop = this.activeDrop();
    this.activeDrop.set(false);
    this.stopTimer();
    // During rest/review return to the set just completed or skipped.
    if (this.state() === 'active' && !wasDrop) {
      if (this.currentSetIndex() > 1) {
        this.currentSetIndex.update(index => index - 1);
      } else {
        this.currentExerciseIndex.update(index => index - 1);
        this.currentSetIndex.set(this.currentExercise()!.sets);
      }
    }
    this.inputsTouched = false;
    this.sessionEndedAt = null;
    this.syncCurrentWeight();
    this.syncCurrentReps();
    this.state.set('active');
    this.checkpointWorkout();
  }

  skipSet() {
    if (this.state() !== 'active') return;
    const exIdx = this.currentExerciseIndex();
    const setIdx = this.currentSetIndex() - 1;
    if (this.activeDrop()) {
      this.activeDrop.set(false);
      this.beginSetRest();
      return;
    }
    this.loggedDrops[exIdx] = this.loggedDrops[exIdx].filter(d => d.setIndex !== setIdx);
    this.loggedWeights[exIdx][setIdx] = null;
    this.loggedReps[exIdx][setIdx] = null;
    this.updateCompletedSets();
    this.advanceSet();
  }

  skipRest() {
    if (this.state() !== 'rest') return;
    this.advanceSet();
  }

  private advanceSet() {
    this.weightInputValid.set(true); this.repsInputValid.set(true);
    this.stopTimer();
    const exercise = this.currentExercise();
    if (!exercise) return;
    if (this.currentSetIndex() < exercise.sets) {
      this.currentSetIndex.update(index => index + 1);
    } else if (this.currentExerciseIndex() + 1 < this.currentRoutine().exercises.length) {
      this.currentExerciseIndex.update(index => index + 1);
      this.currentSetIndex.set(1);
    } else {
      this.state.set('review');
      this.checkpointWorkout();
      return;
    }
    this.inputsTouched = false;
    this.sessionEndedAt = null;
    this.syncCurrentWeight();
    this.syncCurrentReps();
    this.state.set('active');
    this.checkpointWorkout();
  }

  private updateCompletedSets() {
    this.logVersion.update(version => version + 1);
    this.completedSets.set(this.loggedWeights.reduce((total, sets) => total + sets.filter(value => value !== null).length, 0));
  }

  addTime(seconds: number) {
    if (this.state() !== 'rest') return;
    if (seconds > 0) this.restSpan.set((this.restSpan() || this.exerciseRestSeconds()) + seconds);
    this.restDeadline += seconds * 1000;
    this.updateRestTime();
  }

  private stopTimer() {
    this.stopHoldTimer();
    if (this.timerInterval) {
      clearInterval(this.timerInterval);
      this.timerInterval = null;
    }
  }

  // volumul total al sesiunii curente: suma reps×kg pe fiecare set logat
  private sessionVolume(): number {
    return this.loggedDrops.flat().reduce((sum, d) => sum + d.weight * d.reps, 0) + this.loggedWeights.reduce(
      (total, weights, i) =>
        total + weights.reduce<number>((s, w, setIdx) => s + (w ?? 0) * (this.loggedReps[i]?.[setIdx] ?? 0), 0),
      0,
    );
  }

  finishWorkout() {
    if (this.state() !== 'review' || this.saving() || this.completedSets() === 0) return;
    this.stopTimer();

    // rezumatul de final: total ridicat + comparatie cu ultima sesiune identica
    const volume = this.sessionVolume();
    this.finishedVolume.set(Math.round(volume));
    const name = this.currentRoutine().name.trim().toLowerCase();
    const exerciseNames = this.currentRoutine().exercises.map(ex => exerciseKey(ex.name)).sort().join('|');
    const comparable = this.historyWorkouts.filter(w => w.date <= this.targetDate() && w.name.trim().toLowerCase() === name && w.exercises.map(ex => exerciseKey(ex.exerciseName)).sort().join('|') === exerciseNames);
    const previous = comparable[0];
    this.volumeRecord.set(comparable.length > 0 && !this.historyUnavailable() &&
      comparable.every(session => Math.round(volume) > Math.round(workoutVolume(session))));
    this.finishedPrevious.set(previous ?? null);
    this.sessionEndedAt ??= Date.now();
    this.finishedDuration.set(this.cardioOnly() ? this.treadmillLogs().reduce((sum, t) => sum + t.seconds, 0) : Math.min(604800, Math.max(0, Math.floor((this.sessionEndedAt - this.sessionStartedAt) / 1000))));
    this.summaryPage.set(0);
    this.finishedExercises.set(this.currentRoutine().exercises.map((ex,i) => ({name:ex.name, loadChanges: this.completedLoadChanges(i), ...(isTreadmillExercise(ex) ? {seconds: this.loggedReps[i]?.[0] ?? 0} : {}), sets:this.loggedWeights[i].filter(v => v !== null).length, volume:Math.round(this.loggedDrops[i].reduce((sum,d) => sum + d.weight*d.reps,0) + this.loggedWeights[i].reduce<number>((sum,w,j) => sum + (w ?? 0) * (this.loggedReps[i][j] ?? 0),0))})).filter(ex => ex.sets > 0));
    this.finishedDelta.set(previous ? Math.round(volume - workoutVolume(previous)) : null);

    this.saveWorkout();
  }

  cancelWorkout() {
    clearWorkoutDraft(this.authService.currentUserId);
    this.stopTimer();
    if (this.draftInterval) { clearInterval(this.draftInterval); this.draftInterval = null; }
    this.sessionGeneration++;
    this.unlockPageScroll();
    this.state.set('setup');
  }

  readonly savePercent = signal<number | null>(null);
  private saveFrame?: number;
  private saveConfirmed = false;

  private stopSaveAnimation() {
    if (this.saveFrame !== undefined) cancelAnimationFrame(this.saveFrame);
    this.saveFrame = undefined;
  }

  private showSummary() {
    this.stopSaveAnimation();
    this.saving.set(false);
    this.unlockPageScroll();
    this.state.set('finished');
    this.saveConfirmed = false;
    this.message.success(this.savedLocally() ? 'Saved on this device. Syncs when you reconnect.' : 'Workout saved.', { nzClass: 'session-saved-toast' });
  }

  private startSaveAnimation() {
    if (!window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches) {
      this.savePercent.set(null);
      return;
    }
    this.savePercent.set(0);
    const start = performance.now();
    let finishAt = 0;
    let from = 0;
    const tick = (now: number) => {
      // The service only confirms persistence. Never show 100% on a timer alone.
      const elapsed = Math.max(0, now - start - 180);
      if (!this.saveConfirmed) {
        this.savePercent.set(Math.floor(92 * (1 - Math.exp(-elapsed / 650))));
      } else {
        if (!finishAt) {
          finishAt = Math.max(now, start + 180);
          from = this.savePercent() ?? 0;
        }
        const duration = from > 65 ? 240 : 570;
        const t = Math.max(0, now - finishAt) / duration;
        this.savePercent.set(Math.floor(from + (100 - from) * Math.min(1,t)));
        if (now - finishAt >= duration + 230) {
          this.showSummary();
          return;
        }
      }
      this.saveFrame = requestAnimationFrame(tick);
    };
    this.saveFrame = requestAnimationFrame(tick);
  }

  saveWorkout() {
    const workout = this.currentRoutine();
    const dateStr = this.targetDate();
    const uid = this.authService.currentUserId;
    this.saving.set(true);
    this.startSaveAnimation();

    this.workoutService.addWorkout({
      userId: uid,
      clientId: this.sessionClientId,
      name: workout.name,
      date: dateStr,
      notes: this.hasTreadmill() ? timedSessionNotes({version: 1, ...(workout.program ? {program: workout.program} : {}), completed: this.sessionComplete(), treadmill: this.treadmillLogs()}) : workout.program ? programSessionNotes(workout.program, this.sessionComplete()) : 'Auto-finished workout',
      durationSeconds: this.finishedDuration(),
      isPredefined: false,
      kind: 'session',
      exercises: workout.exercises.flatMap((ex, i) => {
        if (isTreadmillExercise(ex)) return [];
        const logged = (this.loggedWeights[i] ?? []).filter((value): value is number => value !== null);
        const reps = (this.loggedReps[i] ?? []).filter((value): value is number => value !== null);
        return {
          ...(this.loggedDrops[i]?.length ? {dropSets: this.loggedDrops[i].map(d => ({...d, setIndex: this.loggedWeights[i].slice(0, d.setIndex).filter(w => w !== null).length}))} : {}),
          exerciseName: ex.name,
          muscleGroup: ex.muscleGroup,
          sets: logged.length,
          // valorile "oficiale" devin maximul lucrat efectiv
          reps: reps.length ? Math.max(...reps) : ex.reps,
          ...(ex.repUnit ? { repUnit: ex.repUnit } : {}),
          weight: logged.length ? Math.max(...logged) : ex.weight,
          ...(logged.length ? { setWeights: logged } : {}),
          ...(reps.length ? { setReps: reps } : {}),
        };
      }).filter(exercise => exercise.sets > 0)
    }).subscribe({
      next: saved => {
        if (!this.workoutService.isDurablySaved(saved)) {
          this.stopSaveAnimation();
          this.saving.set(false);
          this.checkpointWorkout();
          this.message.error('Storage is unavailable and the upload failed. Keep this screen open and retry saving.');
          return;
        }
        this.pendingSavedId.set(saved.id?.startsWith('w_') ? saved.id : null);
        this.saveConfirmed = true;
        clearWorkoutDraft(uid);
        if (!this.componentDestroyed && this.saveFrame === undefined) this.showSummary();
      },
      error: (err) => {
        this.stopSaveAnimation();
        this.saving.set(false);
        console.warn('[start-workout] Failed to auto-save workout', err);
        this.message.error('Failed to save workout data.');
      }
    });
  }

  async exportSummary() {
    if (this.state() !== 'finished' || this.exporting()) return;
    this.exporting.set(true);
    try {
      this.summaryImage.set(await createWorkoutSummaryImage({
        name: this.currentRoutine().name,
        date: this.targetDate(),
        durationSeconds: this.finishedDuration(),
        hasTimedCardio: this.hasTreadmill(),
        sets: this.completedSets(),
        calories: this.finishedCalories(),
        volume: this.cardioOnly() ? null : this.displayLoad(this.finishedVolume()),
        unit: this.weightUnit(),
        exercises: this.finishedExercises().length,
        volumeChange: this.finishedDelta() === null ? null : this.displayLoad(this.finishedDelta()!),
      }));
    } catch { this.message.error('Could not save the image. Please try again.'); }
    finally { this.exporting.set(false); }
  }

  reset() {
    clearWorkoutDraft(this.authService.currentUserId);
    this.stopTimer();
    if (this.draftInterval) { clearInterval(this.draftInterval); this.draftInterval = null; }
    this.sessionGeneration++;
    this.unlockPageScroll();
    this.state.set('setup');
  }

  readonly elapsedClock = signal('0:00');

  private startCheckpoints(): void {
    if (this.draftInterval) clearInterval(this.draftInterval);
    let ticks = 0;
    const updateClock = () => {
      const seconds = Math.max(0, Math.floor(((this.sessionEndedAt ?? Date.now()) - this.sessionStartedAt) / 1000));
      this.elapsedClock.set(Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0'));
    };
    updateClock();
    this.draftInterval = setInterval(() => {
      updateClock();
      if (++ticks % 5 === 0) this.checkpointWorkout();
    }, 1000);
    this.checkpointWorkout();
  }

  @HostListener('window:pagehide')
  @HostListener('document:visibilitychange')
  checkpointWorkout(): void {
    if (this.saveConfirmed) return;
    const state = this.state();
    if (state !== 'active' && state !== 'rest' && state !== 'review') return;
    const stored = writeWorkoutDraft({ version: 1, owner: this.authService.currentUserId, clientId: this.sessionClientId,
      date: this.targetDate(), routine: this.currentRoutine(), state, exerciseIndex: this.currentExerciseIndex(), setIndex: this.currentSetIndex(),
      dropSets: this.loggedDrops, activeDrop: this.activeDrop(),
      weights: this.loggedWeights, reps: this.loggedReps, currentWeight: this.currentWeight(), currentReps: this.currentReps(),
      startedAt: this.sessionStartedAt, endedAt: this.sessionEndedAt, restDeadline: this.restDeadline, restSeconds: this.restTimeTarget(), uniformRest: this.uniformRest,
      holdElapsedMs: Math.min(this.holdTargetSeconds() * 1000, this.holdRunning() ? this.holdAccumulatedMs + Math.max(0, Date.now() - this.holdStartedAt) : this.holdElapsedMs()),
    });
    if (!stored && !this.warnedAboutStorage) {
      this.warnedAboutStorage = true;
      this.message.warning('Device storage is unavailable. Keep this workout open until you save it.');
    }
  }

  private restoreWorkout(): void {
    if (this.workoutInProgress()) return;
    const draft = readWorkoutDraft(this.authService.currentUserId);
    if (!draft) return;
    if (this.workoutService.workouts?.().some(workout => workout.clientId === draft.clientId)) {
      clearWorkoutDraft(this.authService.currentUserId); return;
    }
    this.selectRoutine(draft.routine, draft.routine.id ?? 'recovered', true);
    this.previousBodyOverflow ??= document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    this.sessionClientId = draft.clientId;
    this.targetDate.set(draft.date);
    this.currentExerciseIndex.set(draft.exerciseIndex); this.currentSetIndex.set(draft.setIndex);
    this.loggedDrops = draft.dropSets ?? draft.weights.map(() => []); this.activeDrop.set(draft.activeDrop ?? false);
    this.loggedWeights = draft.weights; this.loggedReps = draft.reps;
    this.currentWeight.set(this.bodyweightActive() ? 0 : draft.currentWeight); this.currentReps.set(draft.currentReps);
    this.sessionStartedAt = draft.startedAt; this.sessionEndedAt = draft.endedAt;
    this.restDeadline = draft.restDeadline; this.restTimeTarget.set(draft.restSeconds); this.uniformRest = draft.uniformRest === true;
    this.holdAccumulatedMs = draft.holdElapsedMs; this.holdElapsedMs.set(draft.holdElapsedMs); this.holdRunning.set(false);
    this.state.set(draft.state); this.inputsTouched = true; this.updateCompletedSets(); this.loadLastWeights();
    if (draft.state === 'rest') {
      this.updateRestTime();
      if (this.state() === 'rest') this.timerInterval = setInterval(() => this.updateRestTime(), 1000);
    }
    this.startCheckpoints();
    this.message.success('Your workout was restored. Continue where you left off.');
  }
}
