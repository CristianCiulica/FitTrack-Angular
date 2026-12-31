import { Workout } from '../../core/models/workout.model';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { WorkoutsComponent } from './workouts.component';
import { indoorCardioWorkout } from '../../core/utils/indoor-cardio';
import { enrollmentWorkout } from '../../core/utils/program-records';

describe('History separates actual strength and indoor cardio', () => {
  it('retains treadmill records through refresh and deletes them through WorkoutService', () => {
    const cardio = {
      ...indoorCardioWorkout(
        {
          version: 1,
          mode: 'walking',
          startedAt: '2026-10-18T10:00:00Z',
          endedAt: '2026-10-18T10:30:00Z',
          distanceMeters: 2000,
          inclinePercent: 4,
          steps: null,
          calories: null,
        },
        'u',
        'indoor_one',
      ),
      id: 'cardio',
    };
    const strength = {
      userId: 'u',
      id: 'strength',
      kind: 'session' as const,
      name: 'Upper',
      date: '2026-10-18',
      exercises: [],
    };
    const marker = enrollmentWorkout(
      {
        version: 1,
        id: 'pg_test',
        programId: 'build-30',
        startDate: '2026-10-18',
        createdAt: '2026-10-18T09:00:00Z',
      },
      'Build',
      'u',
    );
    const records = signal<Workout[]>([cardio, strength, marker]);
    const service = {
      workouts: records,
      getWorkouts: () => of(records()),
      deleteWorkout: vi.fn((id: string) => {
        records.update((list) => list.filter((w) => w.id !== id));
        return of(undefined);
      }),
    };
    TestBed.configureTestingModule({});
    const component = TestBed.runInInjectionContext(
      () =>
        new WorkoutsComponent(
          service as any,
          { sessions: signal([]), getSessions: () => of([]) } as any,
          {} as any,
          {} as any,
          { success: vi.fn() } as any,
          {} as any,
        ),
    );
    component.ngOnInit();
    expect(component.filteredWorkouts().map((w) => w.id)).toEqual(['strength']);
    expect(component.runningSessions().map((s) => s.id)).toEqual(['indoor:cardio']);
    expect(component.runningSessions()[0].indoor?.calories).toBeNull();
    expect(component.months()[0].summary).toMatchObject({
      count: 2, activeDays: 1, seconds: 1800, timed: 1, distance: 2000, peak: 2,
    });
    records.update(items => [...items, { ...strength, id: 'older', date: '2025-12-31' }]);
    expect(component.months().map(group => group.month)).toEqual(['2026-10', '2025-12']);
    component.filter.set('Runs');
    expect(component.months().map(group => group.entries.length)).toEqual([1]);
    expect(component.expanded().has('run:indoor:cardio')).toBe(true);
    component.toggleEntry('run:indoor:cardio');
    expect(component.expanded().size).toBe(0);
    component.filter.set('Workouts');
    expect(component.months().map(group => group.entries.length)).toEqual([1, 1]);
    expect(component.expanded().has('workout:strength')).toBe(true);
    component.deleteRunningSession('indoor:cardio');
    expect(service.deleteWorkout).toHaveBeenCalledWith('cardio');
    expect(component.runningSessions()).toEqual([]);
    expect(component.filteredWorkouts().map(w => w.id)).toEqual(['strength', 'older']);
  });
});

it('sorts within each calendar month before slicing the first page', () => {
  const records = signal<Workout[]>(Array.from({length: 35}, (_, index) => ({
    id: 'w' + index, kind: 'session' as const, userId: 'test', exercises: [],
    name: index < 31 ? 'Upper ' + (90 - index) : 'Arms',
    date: index < 31 ? '2026-10-10' : '2026-09-10',
  })));
  const component = TestBed.runInInjectionContext(() => new WorkoutsComponent(
    {workouts:records} as any, {sessions:signal([])} as any,
    {} as any, {} as any, {} as any, {} as any,
  ));
  component.filter.set('Workouts');
  component.sortWorkouts(2);
  expect(component.months().map(group => group.month)).toEqual(['2026-10']);
  expect(component.months()[0].entries[0].workout?.name).toBe('Upper 60');
  expect(component.months()[0].entries).toHaveLength(30);
  expect(component.months()[0].total).toBe(31);
  expect(component.months()[0].summary?.days).toHaveLength(31);
  expect(component.months()[0].summary?.days[9]).toBe(31);
  component.visibleCount.set(60);
  expect(component.months().map(group => group.entries.length)).toEqual([31,4]);
  component.sortWorkouts(1);
  expect(component.visibleCount()).toBe(30);
  expect(component.months()[0].month).toBe('2026-09');
});
