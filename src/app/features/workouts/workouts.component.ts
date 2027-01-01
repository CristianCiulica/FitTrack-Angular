import { workoutArt } from '../../shared/workout-art';
import {SwipeAction} from '../../shared/motion';
import { HandoffDirective } from '../../shared/handoff.directive';
import { ConfirmationService } from '../../shared/components/confirmation';
import { routeForStorage } from '../../core/utils/route';
import { activityDateKey } from '../../core/utils/activity-calendar';
import { timedSession, TreadmillLog, estimateTreadmillCalories } from '../../core/utils/timed-cardio';
import { CardioHistorySession, indoorCardio, indoorHistorySession } from '../../core/utils/indoor-cardio';
import { finalize } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { durationLabel } from '../../core/utils/workout-history';
import { isWorkoutSession } from '../../core/utils/workout-kind';
import { displayWeight, displayDistance, displaySpeed, distanceUnitLabel, weightUnitLabel } from '../../core/utils/units';
import { Component, DestroyRef, inject, OnInit, signal, computed, linkedSignal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { WorkoutService } from '../../core/services/workout.service';
import { RunningSessionService } from '../../core/services/running-session.service';
import { AuthService } from '../../core/services/auth.service';
import { Workout } from '../../core/models/workout.model';
import { RunSplitsComponent } from '../../shared/components/run-splits/run-splits.component';
import { HistoryRouteComponent } from './history-route.component';
import { RunningSession } from '../../core/models/running-session.model';
import { NzIconModule } from 'ng-zorro-antd/icon';

import { NzMessageService } from 'ng-zorro-antd/message';
import { NzLayoutModule } from 'ng-zorro-antd/layout';
import { WorkoutModalComponent } from '../../shared/components/workout-modal/workout-modal.component';
import { AppMenuComponent } from '../../shared/components/app-menu/app-menu.component';
import { ProfileService } from '../../core/services/profile.service';
import { workoutActivityCalories } from '../../core/utils/workout-calories';

type WorkoutSortColumn = 'name' | 'date' | 'exerciseCount' | 'primaryMuscle' | 'volume';
type SortDirection = 'ascend' | 'descend' | null;

// Draw collapsed routes without loading another tile map for every list item.
function routeThumbnail(run: RunningSession) {
  if (run.routePreview?.length) {
    const [x, y] = run.routePreview[run.routePreview.length - 1];
    return { line: run.routePreview.map(point => point.join(',')).join(' '), end: { x, y } };
  }
  const points = routeForStorage(run.route, 48);
  if (!points.length) return null;
  const longitudeScale = Math.cos(points[0][0] * Math.PI / 180);
  const xs = points.map(point => point[1] * longitudeScale);
  const ys = points.map(point => -point[0]);
  const left = Math.min(...xs), top = Math.min(...ys);
  const width = Math.max(...xs) - left, height = Math.max(...ys) - top;
  const scale = 36 / (Math.max(width, height) || 1);
  const coords = points.map((_, i) => ({
    x: 24 + (xs[i] - left - width / 2) * scale,
    y: 24 + (ys[i] - top - height / 2) * scale,
  }));
  return { line: coords.map(p => p.x.toFixed(1) + ',' + p.y.toFixed(1)).join(' '), end: coords[coords.length - 1] };
}

@Component({
  selector: 'app-workouts',
  standalone: true,
  imports: [SwipeAction,
    HandoffDirective,
    RunSplitsComponent,
    CommonModule,
    NzIconModule,
    NzLayoutModule,
    WorkoutModalComponent,
    AppMenuComponent,
    HistoryRouteComponent,
  ],
  templateUrl: './workouts.component.html',
  styleUrls: ['./workouts.component.scss']
})
export class WorkoutsComponent implements OnInit {
  readonly workoutArt = workoutArt;
  readonly clockTime = new Date();
  readonly minuteAngle = this.clockTime.getMinutes() * 6;
  readonly hourAngle = this.clockTime.getHours() % 12 * 30 + this.minuteAngle / 12;
  get distanceUnit() { return distanceUnitLabel(this.profileService.units()); }
  get weightUnit() { return weightUnitLabel(this.profileService.units()); }
  displayLoad(kg: number) { return displayWeight(kg, this.profileService.units()); }
  distanceValue(meters: number) { return displayDistance(meters, this.profileService.units()); }
  speedValue(kmh: number) { return displaySpeed(kmh, this.profileService.units()); }
  private readonly destroy = inject(DestroyRef);
  readonly durationLabel = durationLabel;
  readonly workouts = computed(() => this.workoutService.workouts().filter(isWorkoutSession));

  readonly runningSessions = computed<CardioHistorySession[]>(() => [
    ...this.runningSessionService.sessions(),
    ...this.workouts().map(indoorHistorySession).filter((session): session is CardioHistorySession => !!session),
  ].sort((a,b) => b.startedAt.localeCompare(a.startedAt)));
  sortColumn = signal<WorkoutSortColumn>('date');
  sortDirection = signal<SortDirection>('descend');
  modalVisible = signal(false);
  modalSaving = signal(false);
  editingWorkout = signal<Workout | null>(null);
  readonly sortOptions: { column: WorkoutSortColumn; direction: 'ascend' | 'descend'; label: string }[] = [
    { column: 'date', direction: 'descend', label: 'Newest first' }, { column: 'date', direction: 'ascend', label: 'Oldest first' },
    { column: 'name', direction: 'ascend', label: 'Name A–Z' }, { column: 'name', direction: 'descend', label: 'Name Z–A' },
    { column: 'exerciseCount', direction: 'descend', label: 'Most exercises' }, { column: 'exerciseCount', direction: 'ascend', label: 'Fewest exercises' },
    { column: 'volume', direction: 'descend', label: 'Highest volume' }, { column: 'volume', direction: 'ascend', label: 'Lowest volume' },
  ];
  readonly filters = ['All', 'Runs', 'Workouts'] as const;
  readonly filter = signal<(typeof this.filters)[number]>('All');
  private readonly timeline = computed(() => {
    const runs = this.filter() === 'Workouts' ? [] : this.runningSessions().map(run => ({
      key: 'run:' + (run.id ?? run.startedAt), date: run.startedAt, run, workout: null,
    }));
    const workouts = this.filter() === 'Runs' ? [] : this.filteredWorkouts().map(workout => ({
      key: 'workout:' + (workout.id ?? workout.date + workout.name), date: workout.date, run: null, workout,
    }));
    const entries = [...runs, ...workouts];
    if (this.filter() !== 'Workouts') entries.sort((a,b) => b.date.localeCompare(a.date));
    return entries;
  });
  readonly visibleCount = linkedSignal(() => {
    this.filter();
    this.sortColumn();
    this.sortDirection();
    return 30;
  });
  readonly hasMore = computed(() => this.timeline().length > this.visibleCount());
  private readonly monthTotals = computed(() => {
    // Aggregate before paging so showing more rows never changes a month's figures.
    const totals = new Map<string, { count: number; activeDays: number; days: number[]; peak: number;
      seconds: number; timed: number; distance: number; volume: number }>();
    for (const entry of this.timeline()) {
      const date = activityDateKey(entry.date);
      const month = date?.slice(0, 7) ?? '';
      let total = totals.get(month);
      if (!total) {
        const last = month ? new Date(Number(month.slice(0, 4)), Number(month.slice(5)), 0).getDate() : 0;
        total = { count: 0, activeDays: 0, days: Array(last).fill(0), peak: 0,
          seconds: 0, timed: 0, distance: 0, volume: 0 };
        totals.set(month, total);
      }
      total.count++;
      if (date) {
        const index = Number(date.slice(8)) - 1;
        if (total.days[index] === 0) total.activeDays++;
        total.peak = Math.max(total.peak, ++total.days[index]);
      }
      const duration = entry.run?.durationSeconds ?? entry.workout?.durationSeconds;
      if (duration != null) {
        total.seconds += duration;
        total.timed++;
      }
      if (entry.run) total.distance += entry.run.distanceMeters;
      if (entry.workout) total.volume += this.getWorkoutVolume(entry.workout);
    }
    return totals;
  });
  readonly months = computed(() => {
    const entries = this.timeline().slice(0, this.visibleCount()).map(entry => ({
      ...entry, thumbnail: entry.run ? routeThumbnail(entry.run) : null,
    }));
    const groups = new Map<string, typeof entries>();
    for (const entry of entries) {
      const month = activityDateKey(entry.date)?.slice(0, 7) ?? '';
      if (!groups.has(month)) groups.set(month, []);
      groups.get(month)!.push(entry);
    }
    return Array.from(groups, ([month, entries]) => ({ month, entries, total: this.monthTotals().get(month)?.count ?? entries.length, summary: this.monthTotals().get(month) })).sort((a,b) =>
      this.filter() === 'Workouts' && this.sortColumn() === 'date' && this.sortDirection() === 'ascend'
        ? a.month.localeCompare(b.month) : b.month.localeCompare(a.month));
  });
  readonly expanded = linkedSignal({
    source: () => ({ filter: this.filter(), first: this.months()[0]?.entries[0]?.key }),
    computation: (source, previous): Set<string> =>
      previous?.source.filter === source.filter && previous.source.first
        ? previous.value : new Set(source.first ? [source.first] : []),
  });
  toggleEntry(key: string): void {
    this.expanded.update(current => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  }

  readonly filteredWorkouts = computed(() => {
    const column = this.sortColumn();
    const direction = this.sortDirection() === 'ascend' ? 1 : -1;
    // Keep months together before paging. Compute volume and exercise counts
    // once per record instead of repeating them for every sort comparison.
    return this.workouts()
      .filter(workout => !indoorCardio(workout))
      .map(workout => ({
        workout, month: activityDateKey(workout.date)?.slice(0, 7) ?? '',
        value: this.getSortValue(workout, column),
      }))
      .sort((a, b) => {
        if (column !== 'date' && a.month !== b.month) return b.month.localeCompare(a.month);
        const comparison = typeof a.value === 'string' && typeof b.value === 'string'
          ? a.value.localeCompare(b.value) : Number(a.value) - Number(b.value);
        return comparison * direction;
      })
      .map(entry => entry.workout);
  });

  sortWorkouts(index: number) {
    const option = this.sortOptions[index];
    this.sortColumn.set(option.column);
    this.sortDirection.set(option.direction);
  }

  getExerciseCount(workout: Workout): number {
    return (workout.exercises?.length ?? 0) + this.treadmillRecords(workout).length;
  }

  getPrimaryMuscle(workout: Workout): string {
    return workout.exercises?.[0]?.muscleGroup ?? (this.treadmillRecords(workout).length ? 'Cardio' : 'Mixed');
  }

  // greutatile reale pe seturi, ex. "60 / 62.5 / 65 kg"
  formatSetWeights(setWeights: number[]): string {
    return setWeights.map(weight => this.displayLoad(weight)).join(' / ') + ' ' + this.weightUnit;
  }

  // repetarile reale pe seturi, ex. "10 / 9 / 8 reps"
  formatSetReps(setReps: number[], repUnit?: 'seconds'): string {
    return setReps.join(' / ') + (repUnit === 'seconds' ? ' sec' : ' reps');
  }

  getWorkoutVolume(workout: Workout): number {
    return workout.exercises?.reduce((total, exercise) => {
      if (exercise.repUnit === 'seconds') return total;
      total += (exercise.dropSets ?? []).reduce((sum, d) => sum + d.weight * d.reps, 0);
      const weights = exercise.setWeights;
      const reps = exercise.setReps;
      // perechi reale reps×kg pe set, cand au fost logate amandoua
      if (weights?.length && reps?.length === weights.length) {
        return total + weights.reduce((s, w, i) => s + w * reps[i], 0);
      }
      if (weights?.length) {
        return total + exercise.reps * weights.reduce((s, w) => s + w, 0);
      }
      return total + exercise.sets * exercise.reps * exercise.weight;
    }, 0) ?? 0;
  }

  // estimare de calorii arse, pe baza greutatii din profil
  getWorkoutCalories(workout: Workout): number {
    return workoutActivityCalories(workout, this.profileService.weightKg());
  }

  treadmillRecords(workout: Workout): TreadmillLog[] { return timedSession(workout)?.treadmill ?? []; }
  treadmillEnergy(log: TreadmillLog): number { return estimateTreadmillCalories(log.seconds, log.weightKg); }

  // ritmul mediu, in stil alergare: min/km (ex. 5'32")
  formatPace(session: RunningSession): string {
    const km = this.distanceValue(session.distanceMeters);
    if (session.distanceMeters < 20 || km <= 0) return '–';
    const secPerKm = session.durationSeconds / km;
    if (!Number.isFinite(secPerKm) || secPerKm <= 0) return '–';
    const rounded = Math.round(secPerKm);
    const mins = Math.floor(rounded / 60);
    const secs = rounded % 60;
    return `${mins}'${secs.toString().padStart(2, '0')}"`;
  }

  private getSortValue(workout: Workout, column: WorkoutSortColumn): string | number {
    switch (column) {
      case 'name':
        return workout.name.toLowerCase();
      case 'date': {
        const time = new Date(workout.date).getTime();
        return Number.isFinite(time) ? time : 0;
      }
      case 'exerciseCount':
        return this.getExerciseCount(workout);
      case 'primaryMuscle':
        return this.getPrimaryMuscle(workout).toLowerCase();
      case 'volume':
        return this.getWorkoutVolume(workout);
    }
  }

  constructor(
    private workoutService: WorkoutService,
    private runningSessionService: RunningSessionService,
    private authService: AuthService,
    private profileService: ProfileService,
    private message: NzMessageService,
    private modalService: ConfirmationService
  ) { }

  readonly loadingWorkouts = signal(true);
  readonly loadingRuns = signal(true);

  ngOnInit() {
    this.refreshWorkouts();
    this.runningSessionService.getSessions().pipe(
      takeUntilDestroyed(this.destroy),
      finalize(() => this.loadingRuns.set(false))
    ).subscribe();
  }

  formatDuration(totalSeconds: number): string {
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;

    if (hours > 0) {
      return `${hours}h ${minutes}m`;
    }
    if (minutes > 0) {
      return `${minutes}m ${seconds}s`;
    }
    return `${seconds}s`;
  }

  refreshWorkouts() {
    this.workoutService.getWorkouts().pipe(
      takeUntilDestroyed(this.destroy),
      finalize(() => this.loadingWorkouts.set(false))
    ).subscribe();
  }

  openEdit(workout: Workout) {
    this.editingWorkout.set(workout);
    this.modalVisible.set(true);
  }

  onModalSave(workout: Partial<Workout>) {
    if (this.modalSaving()) return;
    const editing = this.editingWorkout();
    if (!editing?.id) return;
    this.modalSaving.set(true);
    this.workoutService.updateWorkout(editing.id, workout).subscribe({
      next: () => {
        this.modalSaving.set(false);
        this.modalVisible.set(false);
        this.message.success('Workout updated!');
        this.refreshWorkouts();
      },
      error: () => { this.modalSaving.set(false); this.message.error('Update failed.'); }
    });
  }

  onModalCancel() {
    this.modalVisible.set(false);
  }

  confirmDeleteRunningSession(id: string): void {
    this.modalService.confirm({
      nzTitle: 'Delete this session?', nzContent: 'This recorded activity will be removed from your history.',
      nzCancelText: 'Keep session', nzOkText: 'Delete session', nzOkDanger: true,
      nzOnOk: () => this.deleteRunningSession(id),
    });
  }

  deleteWorkout(id: string) {
    this.modalService.confirm({
      nzTitle: 'Delete workout?',
      nzContent: 'Are you sure you want to delete this workout?',
      nzOkText: 'Delete',
      nzOkDanger: true,
      nzCancelText: 'Cancel',
      nzOnOk: () => {
        this.workoutService.deleteWorkout(id).subscribe({
          next: () => {
            this.refreshWorkouts();
          },
          error: () => this.message.error('Delete failed.')
        });
      }
    });
  }

  deleteRunningSession(id: string) {
    if (!id) return;
    if (id.startsWith('indoor:')) {
      this.workoutService.deleteWorkout(id.slice(7)).subscribe({
        next: () => { this.refreshWorkouts(); },
        error: () => this.message.error('Delete failed.'),
      });
      return;
    }
    this.runningSessionService.deleteSession(id).subscribe({
      next: () => {
        this.runningSessionService.getSessions().pipe(takeUntilDestroyed(this.destroy)).subscribe();
      },
      error: () => this.message.error('Delete failed.')
    });
  }

  logout() {
    this.authService.logout().subscribe();
  }

}
