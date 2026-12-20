import { localDateKey } from '../../../core/utils/weight-progress';
import { MuscleGroup, MUSCLE_GROUPS } from '../../../core/models/workout.model';
import { Component, computed, inject, input, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { WorkoutService } from '../../../core/services/workout.service';
import { ProfileService } from '../../../core/services/profile.service';
import { exerciseRecords, ExerciseRecord } from '../../../core/utils/exercise-records';
import { displayWeight, weightUnitLabel } from '../../../core/utils/units';

@Component({
  selector: 'app-exercise-records',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './exercise-records.component.html',
  styleUrl: './exercise-records.component.scss',
})
export class ExerciseRecordsComponent {
  private readonly workouts = inject(WorkoutService);
  private readonly profile = inject(ProfileService);
  readonly expanded = signal(new Set<string>());
  toggleHistory(key: string, open: boolean) {
    this.expanded.update((current) => {
      const next = new Set(current);
      if (open) next.add(key);
      else next.delete(key);
      return next;
    });
  }
  readonly loading = input(false);
  readonly search = signal('');
  readonly today = input(new Date());
  readonly records = computed(() => exerciseRecords(this.workouts.workouts(), localDateKey(this.today()), true));
  readonly week = computed(() => Array.from({ length: 7 }, (_, index) => {
    const date = new Date(this.today());
    date.setDate(date.getDate() - 6 + index);
    return localDateKey(date);
  }));
  readonly trainingDays = computed(() => {
    const result = new Map<MuscleGroup, Set<string>>();
    const first = this.week()[0];
    for (const record of this.records()) {
      const days = result.get(record.muscleGroup) ?? new Set<string>();
      for (let i = record.sessions.length - 1; i >= 0; i--) {
        const key = record.sessions[i].date.slice(0, 10);
        if (key < first) break;
        days.add(key);
      }
      result.set(record.muscleGroup, days);
    }
    return result;
  });
  readonly feelings = ['Fresh', 'Tired', 'Sore'] as const;
  readonly checkIns = signal(new Map<MuscleGroup, {day: string; value: string}>());
  readonly feeling = computed(() => {
    const group = this.activeGroup();
    const entry = group && this.checkIns().get(group);
    return entry && entry.day === this.week()[6] ? entry.value : '';
  });
  checkIn(value: string) {
    const group = this.activeGroup();
    if (!group) return;
    const updated = new Map(this.checkIns());
    if (this.feeling() === value) updated.delete(group);
    else updated.set(group, { day: this.week()[6], value });
    this.checkIns.set(updated);
  }
  readonly selectedGroup = signal<MuscleGroup | null>(null);
  readonly groups = computed(() =>
    MUSCLE_GROUPS.map((name) => ({
      name,
      count: this.records().filter((r) => r.muscleGroup === name).length,
    })).filter((g) => g.count > 0),
  );
  readonly activeGroup = computed(() =>
    this.groups().some((g) => g.name === this.selectedGroup()) ? this.selectedGroup() : null,
  );
  chooseGroup(group: MuscleGroup | null) {
    this.selectedGroup.set(group);
    this.search.set('');
    this.expanded.set(new Set());
  }
  readonly filtered = computed(() =>
    this.records().filter(
      (r) =>
        r.muscleGroup === this.activeGroup() &&
        r.name.toLowerCase().includes(this.search().trim().toLowerCase()),
    ),
  );
  readonly trends = computed(() => {
    const trends = new Map<string, ReturnType<typeof exerciseTrend>>();
    for (const record of this.filtered()) {
      if (this.expanded().has(record.key)) trends.set(record.key, exerciseTrend(record, this.unit(), kg => this.load(kg)));
    }
    return trends;
  });
  readonly lastTrained = computed(() => {
    const latest = new Map<MuscleGroup, string>();
    for (const record of this.records()) {
      const day = record.sessions.at(-1)?.date.slice(0, 10);
      if (day && day > (latest.get(record.muscleGroup) ?? '')) latest.set(record.muscleGroup, day);
    }
    return latest;
  });
  readonly unit = computed(() => weightUnitLabel(this.profile.units()));
  load(kg: number) {
    return displayWeight(kg, this.profile.units());
  }
}

export function exerciseTrend(record: ExerciseRecord, unit: string, display: (kg: number) => number) {
  const sessions = record.sessions.slice(-12);
  const weighted = !record.timed && record.bestWeight.weight > 0;
  const values = sessions.map(({best}) => weighted ? display(best.weight) : best.reps);
  const min = Math.min(...values);
  const span = Math.max(...values) - min;
  const points = values.map((value, i) => ({
    x: 6 + 288 * i / Math.max(1, values.length - 1),
    y: span ? 70 - 62 * (value - min) / span : 39,
    value, date: sessions[i].date,
  }));
  const last = values.at(-1);
  const stable = values.length >= 2 && last === values.at(-2) &&
    sessions.at(-1)!.best.reps >= sessions.at(-2)!.best.reps;
  return {
    unit: weighted ? unit : record.timed ? 'sec' : 'reps',
    points, line: points.map(p => p.x + ',' + p.y).join(' '),
    suggestion: !stable ? 'Repeat your last best set with controlled form.' :
      record.timed ? 'If comfortable, try five more seconds.' :
      'If your last set felt comfortable, try one more rep at the same load.',
  };
}
