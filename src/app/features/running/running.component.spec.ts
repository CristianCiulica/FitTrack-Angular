import { vi } from 'vitest';
import { of } from 'rxjs';
import { RunningComponent } from './running.component';
import { AuthService } from '../../core/services/auth.service';
import { NzMessageService } from 'ng-zorro-antd/message';
import { RunningSessionService } from '../../core/services/running-session.service';
import { WeatherService } from '../../core/services/weather.service';
import { ConfirmationService } from '../../shared/components/confirmation';

function fix(accuracy = 8): GeolocationPosition {
  return {
    coords: { latitude: 44.4268, longitude: 26.1025, accuracy, altitude: null, altitudeAccuracy: null, heading: null, speed: null },
    timestamp: Date.now(),
  } as GeolocationPosition;
}

describe('Running GPS lifecycle', () => {
  let component: RunningComponent;
  const confirmation = { confirm: vi.fn() };
  let persistence: { checkpointRun: ReturnType<typeof vi.fn>; recoverRun: ReturnType<typeof vi.fn>; clearRunDraft: ReturnType<typeof vi.fn>; setTrackingActive: ReturnType<typeof vi.fn>; saveSession: ReturnType<typeof vi.fn> };
  const geo = { getCurrentPosition: vi.fn(), watchPosition: vi.fn((_success: PositionCallback, _error?: PositionErrorCallback | null, _options?: PositionOptions) => 7), clearWatch: vi.fn() };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1));
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    Object.defineProperty(navigator, 'geolocation', { value: geo, configurable: true });
    persistence = { checkpointRun: vi.fn(), recoverRun: vi.fn(() => null), clearRunDraft: vi.fn(), setTrackingActive: vi.fn(), saveSession: vi.fn(() => of({})) };
    component = new RunningComponent(
      { currentUserId: 'runner' } as AuthService,
      { error: vi.fn(), success: vi.fn(), warning: vi.fn() } as unknown as NzMessageService,
      persistence as unknown as RunningSessionService,
      {} as WeatherService,
      confirmation as unknown as ConfirmationService,
    );
  });

  afterEach(() => {
    component.ngOnDestroy();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('shows a pace only when both time and distance are available', () => {
    expect(component.paceDisplay).toBe('—');
    component.elapsedSeconds = 317;
    expect(component.paceDisplay).toBe('—');
    component.distanceMeters = 1000;
    expect(component.paceDisplay).toBe('5:17');
    component.distanceMeters = 2000;
    expect(component.paceDisplay).toBe('2:39');
  });

  it('ignores an old location request after stop and restart', () => {
    component.startTracking();
    const oldSuccess = geo.getCurrentPosition.mock.calls[0][0];
    component.stopTracking(false);
    component.startTracking();
    oldSuccess(fix());
    expect(geo.watchPosition).not.toHaveBeenCalled();
    geo.getCurrentPosition.mock.calls[1][0](fix());
    expect(geo.watchPosition).toHaveBeenCalledTimes(1);
  });

  it('keeps recording through a watch timeout and accepts the next fix', () => {
    component.startTracking();
    geo.getCurrentPosition.mock.calls[0][0](fix());
    const callbacks = geo.watchPosition.mock.calls[0];
    (callbacks[1] as unknown as PositionErrorCallback)({ code: 3 } as GeolocationPositionError);
    expect(component.isTracking).toBe(true);
    expect(geo.clearWatch).not.toHaveBeenCalled();
    (callbacks[0] as unknown as PositionCallback)(fix(6));
    expect(component.gpsAccuracy).toBe(6);
  });

  it('does not seed a route from a wildly inaccurate calibration fix', () => {
    component.startTracking();
    geo.getCurrentPosition.mock.calls[0][0](fix(1200));
    vi.advanceTimersByTime(10000);
    expect(component.isCalibrating).toBe(true);
    expect(component.distanceMeters).toBe(0);
    (geo.watchPosition.mock.calls[0][0] as unknown as PositionCallback)(fix(10));
    vi.advanceTimersByTime(250);
    expect(component.isCalibrating).toBe(false);
  });

  it('ignores queued watch callbacks after the page is destroyed', () => {
    component.startTracking();
    geo.getCurrentPosition.mock.calls[0][0](fix());
    const callback = geo.watchPosition.mock.calls[0][0] as unknown as PositionCallback;
    component.ngOnDestroy();
    callback(fix(1));
    expect(component.gpsAccuracy).toBe(8);
    expect(geo.clearWatch).toHaveBeenCalledWith(7);
  });
  it('checkpoints the elapsed run periodically and before component teardown', () => {
    component.startTracking();
    geo.getCurrentPosition.mock.calls[0][0](fix());
    vi.advanceTimersByTime(8000);
    expect(component.isCalibrating).toBe(false);
    vi.advanceTimersByTime(12000);
    expect(persistence.checkpointRun.mock.calls.at(-1)![0].durationSeconds).toBeGreaterThanOrEqual(10);
    component.ngOnDestroy();
    expect(persistence.checkpointRun.mock.calls.at(-1)![0].route).toEqual([[44.4268, 26.1025]]);
    expect(persistence.clearRunDraft).not.toHaveBeenCalled();
    expect(persistence.saveSession).not.toHaveBeenCalled();
  });

  it('freezes metrics and ignores queued positions while paused, then saves only active time', async () => {
    component.startTracking();
    geo.getCurrentPosition.mock.calls[0][0](fix());
    vi.advanceTimersByTime(18000);
    const previousWatch = geo.watchPosition.mock.calls[0][0];
    await component.togglePause();
    expect(component.isPaused()).toBe(true);
    expect(geo.clearWatch).toHaveBeenCalledWith(7);
    vi.advanceTimersByTime(60000);
    previousWatch(fix(2));
    expect(component.elapsedSeconds).toBe(10);
    expect(component.gpsAccuracy).toBe(8);
    await component.togglePause();
    vi.advanceTimersByTime(3000);
    component.confirmStopTracking();
    const options = confirmation.confirm.mock.calls.at(-1)![0];
    expect(options.stats[1].value).toBe('00:13');
    await options.onSecondary();
    expect(persistence.saveSession.mock.calls[0][0].durationSeconds).toBe(13);
  });

  it('requires a complete hold, then can discard the checkpoint without creating a history entry', async () => {
    component.startTracking();
    geo.getCurrentPosition.mock.calls[0][0](fix());
    vi.advanceTimersByTime(10000);
    const vibrate = vi.fn();
    vi.stubGlobal('navigator', { geolocation: geo, vibrate });
    component.startHold();
    vi.advanceTimersByTime(400);
    component.cancelHold();
    vi.advanceTimersByTime(1000);
    expect(confirmation.confirm).not.toHaveBeenCalled();
    expect(vibrate).not.toHaveBeenCalled();
    component.startHold();
    vi.advanceTimersByTime(component.holdDurationMs);
    expect(vibrate).toHaveBeenCalledExactlyOnceWith(80);
    expect(confirmation.confirm).toHaveBeenCalledTimes(1);
    await confirmation.confirm.mock.calls[0][0].nzOnOk();
    expect(component.isTracking).toBe(false);
    expect(persistence.saveSession).not.toHaveBeenCalled();
    expect(persistence.clearRunDraft).toHaveBeenCalledOnce();
  });

  const recovered = { version: 1, updatedAt: Date.now(), session: { userId: 'runner', mode: 'running', startedAt: '2026-10-03T09:00:00Z', endedAt: '2026-10-03T09:10:00Z', durationSeconds: 600, distanceMeters: 1000, steps: 833, averageSpeedKmh: 6, calories: 60, route: [[44.4268, 26.1025]] } };

  it('saves a recovered run without counting the time the browser was closed', () => {
    persistence.recoverRun.mockReturnValue(recovered);
    component.restoreRun();
    expect(component.recoveredRun).toBe(true);
    expect(component.isTracking).toBe(false);
    vi.advanceTimersByTime(3600000);
    component.saveRecoveredRun();
    component.saveRecoveredRun();
    expect(persistence.saveSession).toHaveBeenCalledTimes(1);
    expect(persistence.saveSession.mock.calls[0][0]).toMatchObject({ durationSeconds: 600, distanceMeters: 1000, endedAt: new Date(recovered.session.endedAt).toISOString() });
    expect(persistence.saveSession.mock.calls[0][1]).toBe(true);
  });

  it('records a boundary after recovery on the active clock and retains the partial kilometre', () => {
    persistence.recoverRun.mockReturnValue({
      ...recovered, session: { ...recovered.session, distanceMeters: 950, kilometreTimes: [] },
    });
    component.restoreRun();
    vi.advanceTimersByTime(60000);
    component.resumeRecoveredRun();
    const callback = geo.watchPosition.mock.calls[0][0];
    callback(fix());
    vi.advanceTimersByTime(20000);
    callback({ ...fix(), coords: { ...fix().coords, latitude: 44.4277 } });
    component.stopTracking();
    const saved = persistence.saveSession.mock.calls[0][0];
    expect(saved.distanceMeters).toBeGreaterThan(1040);
    expect(saved.kilometreTimes).toHaveLength(1);
    expect(saved.kilometreTimes[0]).toBeCloseTo(610, 0);
    expect(saved.durationSeconds).toBe(620);
  });

  it('resumes with the recorded duration and a fresh GPS anchor instead of adding the missing gap', () => {
    persistence.recoverRun.mockReturnValue(recovered);
    component.restoreRun();
    vi.advanceTimersByTime(3600000);
    component.quickStartRun();
    expect(geo.getCurrentPosition).not.toHaveBeenCalled();
    component.resumeRecoveredRun();
    vi.advanceTimersByTime(5000);
    const callback = geo.watchPosition.mock.calls[0][0] as unknown as PositionCallback;
    callback({ ...fix(), coords: { ...fix().coords, latitude: 45 } });
    expect(component.elapsedSeconds).toBe(605);
    expect(component.distanceMeters).toBe(1000);
    expect(persistence.checkpointRun.mock.calls.at(-1)![0].route).toEqual(recovered.session.route);
    component.stopTracking();
    expect(persistence.saveSession.mock.calls[0][0].durationSeconds).toBe(605);
  });

});
