import { signal } from '@angular/core';
import { readProgramSession } from '../../core/utils/program-records';
import { vi } from 'vitest';
import { of, throwError, Subject } from 'rxjs';
import { StartWorkoutComponent } from './start-workout.component';

describe('Workout session recovery', () => {
  let component: StartWorkoutComponent;
  let save: ReturnType<typeof vi.fn>;
  let history: ReturnType<typeof vi.fn>;
  const savedRecords = signal<{ id: string }[]>([]);
  beforeEach(() => {
    vi.useFakeTimers();
    savedRecords.set([]);
    save = vi.fn(() => of({ id: 'saved' }));
    history = vi.fn(() => of([]));
    component = new StartWorkoutComponent(
      { currentUserId: 'test' } as any,
      { workouts: savedRecords, getWorkouts: history, addWorkout: save, isDurablySaved: () => true } as any,
      { weightKg: () => 75 } as any,
      { success: vi.fn(), error: vi.fn(), warning: vi.fn() } as any,
      { queryParams: of({}) } as any,
      { confirm: vi.fn() } as any,
    );
    component.selectRoutine({ name: 'Two exercises', exercises: [
      { name: 'Press', sets: 2, reps: 10, weight: 50, muscleGroup: 'Chest' },
      { name: 'Row', sets: 1, reps: 8, weight: 40, muscleGroup: 'Back' },
    ] }, 'test');
    component.startWorkout(90);
  });
  afterEach(() => { component.ngOnDestroy(); vi.useRealTimers(); });

  it('keeps the session active until discard is confirmed, then unlocks the page', () => {
    const confirm = vi.mocked(component['modalService'].confirm);
    component.confirmStopWorkout();
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(component.state()).toBe('active');
    confirm.mock.calls[0][0].nzOnOk?.();
    expect(component.state()).toBe('setup');
    expect(document.body.style.overflow).not.toBe('hidden');
  });

  it('vibrates once when rest expires, including added time, and stays silent on skip', () => {
    const vibrate = vi.fn();
    vi.stubGlobal('navigator', { vibrate });
    try {
      component.finishSet();
      expect(vibrate).toHaveBeenCalledExactlyOnceWith(30);
      vibrate.mockClear();
      component.skipRest();
      expect(vibrate).not.toHaveBeenCalled();
      component.finishSet();
      expect(vibrate).toHaveBeenCalledExactlyOnceWith(30);
      vibrate.mockClear();
      component.addTime(15);
      vi.advanceTimersByTime(104_000);
      expect(vibrate).not.toHaveBeenCalled();
      vi.advanceTimersByTime(2_000);
      component.updateRestTime();
      expect(vibrate).toHaveBeenCalledExactlyOnceWith(200);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('counts session time across exercise and rest, including a suspended clock', () => {
    vi.advanceTimersByTime(12_000);
    component.finishSet();
    vi.setSystemTime(Date.now() + 60_000);
    vi.advanceTimersByTime(1_000);
    expect(component.elapsedClock()).toBe('1:13');
  });

  it('opens the gym collection and closes it when starting the selected leg session', () => {
    component.cancelWorkout();
    component.openGymPlan();
    expect(component.gymPlanOpen()).toBe(true);
    const legs = component.gymRoutines.find(routine => routine.name === 'LEGS')!;
    component.restPicker = { open: vi.fn() } as any;
    component.startFromGymPlan(legs);
    expect(component.restPicker.open).toHaveBeenCalledOnce();
    expect(component.state()).toBe('setup');
    component.startWorkout(75);
    expect(component.gymPlanOpen()).toBe(false);
    expect(component.state()).toBe('active');
    expect(component.currentExercise()?.name).toBe('Leg Press');
    expect(component.totalSets()).toBe(24);
    expect(component.currentRoutine().exercises.at(-1)).toMatchObject({name: 'Machine Calf Raise', sets: 3, reps: 12});
    expect(component.currentRoutine().exercises.at(-2)?.name).toBe('Leg Raises');
    component.finishSet();
    expect(component.restClock()).toBe('1:15');
    component.skipRest();
    expect(component.currentSetIndex()).toBe(2);
    expect(component.currentExercise()?.name).toBe('Leg Press');
    component.openGymPlan();
    expect(component.gymPlanOpen()).toBe(false);
  });

  it('starts the home lower session with its ranges and timed plank', () => {
    component.cancelWorkout();
    component.openHomePlan();
    expect(component.gymPlanOpen()).toBe(true);
    expect(component.collectionTotalSets()).toBe(36);
    const lower = component.homeRoutines[1];
    component.restPicker = { open: vi.fn() } as any;
    component.startFromGymPlan(lower);
    component.startWorkout();
    expect(component.gymPlanOpen()).toBe(false);
    expect(component.totalSets()).toBe(20);
    expect(component.currentExercise()?.repRange).toBe('8–15');
    for (let i = 0; i < 14; i++) component.skipSet();
    expect(component.currentExercise()?.name).toBe('Plank');
    expect(component.currentExercise()?.repUnit).toBe('seconds');
    expect(component.holdTargetSeconds()).toBe(30);
    for (let i = 0; i < 3; i++) component.skipSet();
    expect(component.currentExercise()?.name).toBe('Leg Raises');
    expect(component.currentExercise()?.reps).toBe(20);
    component.openHomePlan();
    expect(component.gymPlanOpen()).toBe(false);
  });

  it.each([true, false])('saves linked program progress with completed=%s', (complete) => {
    component.currentRoutine.update(r => ({ ...r, program: { enrollmentId: 'pg_test', programId: 'build-30', dayIndex: 0, sessionId: 'upper-a' } }));
    while (component.state() !== 'review') {
      if (component.state() === 'rest') component.skipRest();
      else if (complete || component.completedSets() === 0) component.finishSet();
      else component.skipSet();
    }
    component.finishWorkout();
    expect(readProgramSession(save.mock.calls[0][0])).toMatchObject({ enrollmentId: 'pg_test', completed: complete, dayIndex: 0 });
    expect(save.mock.calls[0][0].exercises.reduce((sum: number, ex: any) => sum + ex.sets, 0)).toBe(complete ? 3 : 1);
  });

  it('normalizes legacy fractional set counts before allocating session slots', () => {
    component.selectRoutine({ name: 'Legacy', exercises: [{ name: 'Press', sets: 2.5, reps: 10, weight: 50, muscleGroup: 'Chest' }] }, 'legacy');
    expect(() => component.startWorkout()).not.toThrow();
    expect(component.totalSets()).toBe(2);
  });

  it('logs a timed hold in seconds and restores its unit in the library', () => {
    component.selectRoutine({ name: 'Timed session', exercises: [
      { name: 'Wide Squat Hold', sets: 1, reps: 30, repUnit: 'seconds', weight: 0, muscleGroup: 'Legs' },
      { name: 'Kickback (per leg)', sets: 1, reps: 20, weight: 0, muscleGroup: 'Legs' },
    ] }, 'timed-session');
    component.startWorkout();
    expect(component.totalSets()).toBe(2);
    expect(component.currentExercise()?.name).toBe('Wide Squat Hold');
    expect(component.currentExercise()?.repUnit).toBe('seconds');
    expect(component.currentReps()).toBe(0);
    component.toggleHoldTimer();
    vi.advanceTimersByTime(25000);
    component.finishSet(); component.skipRest();
    expect(component.currentExercise()?.name).toBe('Kickback (per leg)');
    expect(component.currentReps()).toBe(20);
    component.skipSet();
    component.finishWorkout();
    const saved = save.mock.calls[0][0];
    expect(saved.exercises).toEqual([expect.objectContaining({
      exerciseName: 'Wide Squat Hold', sets: 1, reps: 25, repUnit: 'seconds', setReps: [25], weight: 0,
    })]);
    expect(saved.kind).toBe('session');
    history.mockReturnValue(of([{ ...saved, kind: 'routine' }, saved]));
    component.ngOnInit();
    expect(component.personalRoutines()[0].exercises[0].repUnit).toBe('seconds');
  });

  it('returns to a skipped set and crosses exercise boundaries', () => {
    component.skipSet();
    component.skipSet();
    expect(component.currentExerciseIndex()).toBe(1);
    component.previousSet();
    expect(component.currentExerciseIndex()).toBe(0);
    expect(component.currentSetIndex()).toBe(2);
    component.previousSet();
    expect(component.currentSetIndex()).toBe(1);
    expect(component.completedSets()).toBe(0);
  });

  function startHold(sets = 2) {
    component.selectRoutine({ name: 'Timed holds', exercises: [{ name: 'Squat Hold', sets, reps: 30, repUnit: 'seconds', weight: 0, muscleGroup: 'Legs' }] }, 'hold');
    component.startWorkout();
  }

  it('excludes paused time and completes a timed set automatically exactly once', () => {
    startHold();
    component.toggleHoldTimer(); vi.advanceTimersByTime(10000);
    component.toggleHoldTimer();
    expect(component.holdRemainingSeconds()).toBe(20);
    vi.advanceTimersByTime(60000);
    expect(component.holdRemainingSeconds()).toBe(20);
    component.toggleHoldTimer(); vi.advanceTimersByTime(20000);
    expect(component.state()).toBe('rest');
    expect(component.holdRunning()).toBe(false);
    expect(component.completedSets()).toBe(1);
    component.updateHoldTimer();
    expect(component.completedSets()).toBe(1);
    component.skipRest();
    expect(component.holdRemainingSeconds()).toBe(30);
    expect(component.currentReps()).toBe(0);
  });

  it('resets without recording a phantom set and saves only the measured early finish', () => {
    startHold(1);
    component.finishSet();
    expect(component.completedSets()).toBe(0);
    component.toggleHoldTimer(); vi.advanceTimersByTime(7500);
    component.resetHoldTimer();
    expect(component.holdRunning()).toBe(false);
    expect(component.holdRemainingSeconds()).toBe(30);
    expect(component.currentReps()).toBe(0);
    component.toggleHoldTimer(); vi.advanceTimersByTime(12500);
    component.finishSet(); component.skipRest(); component.finishWorkout();
    expect(save.mock.calls[0][0].exercises[0].setReps).toEqual([12]);
  });

  it('catches up a suspended hold and rest without starting the next hold', () => {
    startHold(); component.toggleHoldTimer();
    vi.setSystemTime(Date.now() + 130000);
    component.updateRestTime();
    expect(component.state()).toBe('active');
    expect(component.currentSetIndex()).toBe(2);
    expect(component.completedSets()).toBe(1);
    expect(component.holdRunning()).toBe(false);
    expect(component.holdRemainingSeconds()).toBe(30);
    vi.advanceTimersByTime(40000);
    expect(component.completedSets()).toBe(1);
  });

  it('cancels a running timer when skipping or returning to an earlier set', () => {
    startHold(); component.toggleHoldTimer(); vi.advanceTimersByTime(5000);
    component.skipSet(); component.toggleHoldTimer(); vi.advanceTimersByTime(1000);
    component.previousSet();
    expect(component.currentSetIndex()).toBe(1);
    expect(component.holdRunning()).toBe(false);
    vi.advanceTimersByTime(60000);
    expect(component.state()).toBe('active');
    expect(component.completedSets()).toBe(0);
    component.toggleHoldTimer(); component.cancelWorkout(); vi.advanceTimersByTime(60000);
    expect(component.state()).toBe('setup');
    expect(component.completedSets()).toBe(0);
  });

  it('edits a completed set without counting it twice or losing later sets', () => {
    component.finishSet(); component.skipRest();
    component.currentWeight.set(55); component.finishSet(); component.skipRest();
    component.previousSet();
    expect(component.currentWeight()).toBe(55);
    component.currentWeight.set(60); component.finishSet(); component.skipRest();
    component.finishSet(); component.skipRest();
    expect(component.state()).toBe('review');
    expect(component.completedSets()).toBe(3);
    component.finishWorkout();
    const saved = save.mock.calls[0][0];
    expect(saved.exercises[0].setWeights).toEqual([50, 60]);
    expect(saved.exercises[0].setReps).toEqual([10, 10]);
    expect(component.finishedVolume()).toBe(1420);
    component.finishWorkout();
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('returns from rest to the same set and cancels the rest timer', () => {
    component.finishSet(); component.previousSet();
    expect(component.currentSetIndex()).toBe(1);
    vi.advanceTimersByTime(95000);
    expect(component.state()).toBe('active');
    expect(component.currentSetIndex()).toBe(1);
  });

  it('catches up an expired rest after the browser suspends timers, advancing only one set', () => {
    component.finishSet();
    vi.setSystemTime(Date.now() + 120000);
    component.updateRestTime();
    expect(component.state()).toBe('active');
    expect(component.currentSetIndex()).toBe(2);
    expect(component.completedSets()).toBe(1);
    component.updateRestTime();
    expect(component.currentSetIndex()).toBe(2);
  });

  it('keeps rest adjustments after the next tick and when resuming', () => {
    component.finishSet();
    component.addTime(10);
    vi.advanceTimersByTime(1000);
    expect(component.restTimeRemaining()).toBe(99);
    component.addTime(-10);
    vi.setSystemTime(Date.now() + 30000);
    component.updateRestTime();
    expect(component.restTimeRemaining()).toBe(59);
  });

  it('lets the final skipped set be recovered before saving', () => {
    component.skipSet(); component.skipSet(); component.skipSet();
    expect(component.state()).toBe('review');
    component.finishWorkout();
    expect(save).not.toHaveBeenCalled();
    component.previousSet();
    expect(component.currentExerciseIndex()).toBe(1);
    component.finishSet(); component.skipRest(); component.finishWorkout();
    expect(save.mock.calls[0][0].exercises).toHaveLength(1);
    expect(save.mock.calls[0][0].exercises[0].exerciseName).toBe('Row');
  });

  it('does not mark skipped sets completed or include them in saved volume', () => {
    component.skipSet(); component.currentWeight.set(60); component.finishSet(); component.skipRest(); component.skipSet();
    expect(component.progressPercent()).toBe(33);
    component.finishWorkout();
    expect(component.finishedVolume()).toBe(600);
    expect(save.mock.calls[0][0].exercises[0].sets).toBe(1);
  });

  it('holds below 100 until durable save and ignores duplicate taps during completion', () => {
    const pending = new Subject<{ id: string }>();
    save.mockReturnValue(pending);
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    let frame!: FrameRequestCallback;
    vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => { frame = fn; return 1; });
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    try {
      component.finishSet(); component.skipRest(); component.skipSet(); component.skipSet();
      component.finishWorkout();
      const start = performance.now();
      expect(component.savePercent()).toBe(0);
      frame(start + 8000);
      expect(component.savePercent()).toBeGreaterThan(0);
      expect(component.savePercent()).toBeLessThan(100);
      pending.next({ id: 'confirmed' });
      frame(start + 8100);
      frame(start + 8400);
      expect(component.savePercent()).toBe(100);
      component.finishWorkout();
      expect(save).toHaveBeenCalledTimes(1);
      frame(start + 9000);
      expect(component.state()).toBe('finished');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('stays in review and permits retry when saving fails', () => {
    save.mockImplementation(() => throwError(() => new Error('Offline')));
    component.finishSet(); component.skipRest(); component.skipSet(); component.skipSet(); component.finishWorkout();
    expect(component.state()).toBe('review');
    expect(component.saving()).toBe(false);
    expect(component.canLeaveWorkout()).toBe(false);
  });
  it('prefills the corresponding previous set as a real pair and keeps edited completed sets', () => {
    history.mockReturnValue(of([{date:component.targetDate(),name:'Two exercises',userId:'test',exercises:[{exerciseName:'Press',muscleGroup:'Chest',sets:2,reps:12,weight:60,setWeights:[50,60],setReps:[12,8]}]}]));
    component.startWorkout();
    expect(component.currentWeight()).toBe(50); expect(component.currentReps()).toBe(12);
    component.finishSet(); component.skipRest();
    expect(component.currentWeight()).toBe(60); expect(component.currentReps()).toBe(8);
    component.onWeightInput('65'); component.finishSet(); component.previousSet();
    expect(component.currentWeight()).toBe(65);
  });

  it('does not overwrite typing when history arrives late', () => {
    const response = new Subject<any[]>(); history.mockReturnValue(response);
    component.startWorkout(); component.onWeightInput('72.5');
    response.next([{date:component.targetDate(),name:'Past',userId:'test',exercises:[{exerciseName:'Press',muscleGroup:'Chest',sets:1,reps:8,weight:40}]}]);
    expect(component.currentWeight()).toBe(72.5);
    expect(component.previousSetData()?.weight).toBe(40);
  });

  it('saves actual elapsed time, excluding save retries, and marks local-only saves honestly', () => {
    vi.advanceTimersByTime(90000);
    component.finishSet(); component.skipRest(); component.skipSet(); component.skipSet();
    save.mockReturnValueOnce(throwError(() => new Error('Offline')));
    component.finishWorkout();
    vi.advanceTimersByTime(10000);
    savedRecords.set([{ id: 'w_local' }]);
    save.mockReturnValueOnce(of({id:'w_local'})); component.finishWorkout();
    expect(save.mock.calls[1][0].durationSeconds).toBe(90);
    expect(component.finishedDuration()).toBe(90);
    expect(component.savedLocally()).toBe(true);
    savedRecords.set([{ id: 'confirmed' }]);
    expect(component.savedLocally()).toBe(false);
  });

});

describe('Workout draft and immediate input', () => {
  let component: StartWorkoutComponent;
  const create = (params = {}) => new StartWorkoutComponent({ currentUserId: 'recovery-test' } as any, { getWorkouts: () => of([]), addWorkout: () => of({ id: 'saved' }), isDurablySaved: () => true } as any,
    { weightKg: () => 75, units: () => 'metric' } as any, { success: vi.fn(), error: vi.fn(), warning: vi.fn() } as any, { queryParams: of(params) } as any, { confirm: vi.fn() } as any);
  beforeEach(() => {
    localStorage.clear(); vi.useFakeTimers(); component = create();
    component.selectRoutine({ name: 'Legs', exercises: [{ name: 'Squat', sets: 2, reps: 20, weight: 50, muscleGroup: 'Legs' }] }, 'legs');
    component.startWorkout();
  });
  afterEach(() => { component.ngOnDestroy(); vi.useRealTimers(); });
  it('uses the selected rest across recovery even when the exercise specifies another duration', () => {
    component.cancelWorkout();
    component.selectRoutine({ name: 'Legs', exercises: [{ name: 'Squat', sets: 3, reps: 10, weight: 20, muscleGroup: 'Legs', restSeconds: 30 }] }, 'legs');
    component.startWorkout(85);
    component.finishSet();
    vi.advanceTimersByTime(10_000);
    component.ngOnDestroy(); component = create(); component.ngOnInit();
    expect(component.restTimeRemaining()).toBe(75);
    vi.advanceTimersByTime(75_000);
    expect(component.currentSetIndex()).toBe(2);
    component.finishSet();
    expect(component.restTimeRemaining()).toBe(85);
  });
  it('opens the recommended plan from onboarding when there is no active session', () => {
    component.cancelWorkout(); component.ngOnDestroy();
    component = create({ plan: 'push-pull-legs' }); component.ngOnInit();
    expect(component.gymPlanOpen()).toBe(true);
    expect(component.gymRoutines.map(routine => routine.name)).toEqual(['Push Hypertrophy', 'Pull Hypertrophy', 'LEGS']);
  });
  it('preserves a recovered session instead of covering it with the recommended plan', () => {
    component.ngOnDestroy();
    component = create({ plan: 'push-pull-legs' }); component.ngOnInit();
    expect(component.currentRoutine().name).toBe('Legs');
    expect(component.state()).toBe('active');
    expect(component.gymPlanOpen()).toBe(false);
  });
  it('restores logged sets and an expired rest after the component is recreated', () => {
    component.onRepsInput('18'); component.onWeightInput('52.5'); component.finishSet();
    component.ngOnDestroy(); vi.setSystemTime(Date.now() + 100000);
    component = create(); component.ngOnInit();
    expect(component.currentRoutine().name).toBe('Legs'); expect(component.completedSets()).toBe(1);
    expect(component.state()).toBe('active'); expect(component.currentSetIndex()).toBe(2);
    component.previousSet(); expect(component.currentReps()).toBe(18); expect(component.currentWeight()).toBe(52.5);
  });
  it('logs typed values immediately and blocks invalid values instead of saving old defaults', () => {
    component.onWeightInput('25'); component.onRepsInput('8'); component.finishSet(); component.previousSet();
    expect(component.currentWeight()).toBe(25); expect(component.currentReps()).toBe(8);
    component.onWeightInput('5025'); component.finishSet(); expect(component.state()).toBe('active');
    component.adjustWeight(-2.5); component.onRepsInput('8.5'); component.finishSet(); expect(component.state()).toBe('active');
  });
});
