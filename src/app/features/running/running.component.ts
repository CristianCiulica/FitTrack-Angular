import { vibrate } from '../../core/utils/haptics';
import { ConfirmationService } from '../../shared/components/confirmation';
import { RouteMapComponent } from '../../shared/components/route-map/route-map.component';
import { RunSplitsComponent } from '../../shared/components/run-splits/run-splits.component';
import { durationLabel } from '../../core/utils/workout-history';
import { FitAction } from '../../shared/glisse/controls';
import { Subscription } from 'rxjs';
import { NativeRunService, NativeRunSnapshot } from '../../core/services/native-run.service';
import { ProfileService } from '../../core/services/profile.service';
import { recordKilometres, validKilometreTimes } from '../../core/utils/run-splits';
import { displayDistance, displaySpeed, distanceUnitLabel } from '../../core/utils/units';
import { LiquidGlassDirective } from '../../shared/components/liquid-glass/liquid-glass.directive';
import { MAP_TILE_URL, MAP_TILE_OPTIONS } from '../../core/config/map-tiles';
import { AfterViewInit, Component, OnDestroy, OnInit, ViewChild, ElementRef, NgZone, Optional, HostListener, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import * as L from 'leaflet';
import { NzLayoutModule } from 'ng-zorro-antd/layout';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzCardModule } from 'ng-zorro-antd/card';
import { NzMessageService } from 'ng-zorro-antd/message';
import { AuthService } from '../../core/services/auth.service';
import { RunningSessionService } from '../../core/services/running-session.service';
import { WeatherService, WeatherSummary } from '../../core/services/weather.service';
import { AppMenuComponent } from '../../shared/components/app-menu/app-menu.component';
import { NzModalModule } from 'ng-zorro-antd/modal';
import { RunningSession } from '../../core/models/running-session.model';

const GPS_CALIBRATION_MS = 5000;
const GPS_CALIBRATION_TIMEOUT_MS = 8000;
const GPS_REQUIRED_FIXES = 3;
const GPS_MAX_ACCURACY_METERS = 50;
const GPS_CALIBRATION_MAX_ACCURACY_METERS = 35;
const GPS_MARKER_MAX_ACCURACY_METERS = 120;
const WEATHER_FALLBACK_CITY = 'Bucharest';

interface AcceptedPosition {
  point: L.LatLng;
  timestamp: number;
  accuracy: number;
}

@Component({
  selector: 'app-running',
  standalone: true,
  imports: [
    FitAction, RouteMapComponent, RunSplitsComponent,
    LiquidGlassDirective,
    CommonModule,
    NzLayoutModule,
    NzButtonModule,
    NzIconModule,
    NzCardModule,
    AppMenuComponent,
    NzModalModule,
  ],
  templateUrl: './running.component.html',
  styleUrls: ['./running.component.scss'],
})
export class RunningComponent implements AfterViewInit, OnDestroy, OnInit {
  @ViewChild('runningMap') mapContainer?: ElementRef<HTMLElement>;
  @ViewChild('recordingPanel') recordingPanel?: ElementRef<HTMLElement>;

  isTracking = false;
  readonly isPaused = signal(false);
  readonly nativeBusy = signal(false);
  readonly holdingEnd = signal(false);
  private holdEndTimer?: ReturnType<typeof setTimeout>;
  readonly holdDurationMs = 800;
  readonly mapCredit = MAP_TILE_OPTIONS.attribution;
  isCalibrating = false;
  readonly statusText = signal('Tap Start to begin tracking.');
  calibrationSecondsRemaining = GPS_CALIBRATION_MS / 1000;
  gpsAccuracy?: number;
  weatherExpanded = false;
  activityExpanded = false;
  readonly finishedRun = signal<Omit<RunningSession, 'id'> | null>(null);
  readonly durationLabel = durationLabel;
  distanceValue(meters: number): number {
    return displayDistance(meters, this.profileService?.units() ?? 'metric');
  }


  weatherLoading = true;
  weatherError = '';
  weather?: WeatherSummary;

  distanceMeters = 0;
  steps = 0;
  avgSpeedKmh = 0;
  calories = 0;
  elapsedSeconds = 0;

  readonly mapUnavailable = signal(false);
  readonly mapExpanded = signal(false);

  toggleMap(): void {
    this.mapExpanded.update(value => !value);
    this.resizeMap();
  }

  private tiles?: L.TileLayer;
  private map?: L.Map;

  @HostListener('window:online')
  retryMap(): void {
    this.tiles?.redraw();
  }

  private polyline?: L.Polyline;
  private polylineCasing?: L.Polyline;
  private kilometreTimes: number[] | undefined = [];
  private routePoints: [number, number][] = [];
  private marker?: L.Marker;
  private range?: L.Circle;
  readonly showRange = signal(false);
  toggleRange() {
    this.showRange.update(shown => !shown);
    this.drawRange();
  }
  private drawRange() {
    const center = this.marker?.getLatLng() ?? this.initialPosition;
    if (!this.showRange() || this.isTracking || !center || !this.map) {
      this.range?.remove();
      this.range = undefined;
      return;
    }
    if (this.range) this.range.setLatLng(center);
    else this.range = L.circle(center, {
      radius:500, color:'#1766d7', weight:2, fillOpacity:.08, dashArray:'6 6', interactive:false
    }).addTo(this.map);
    this.map.fitBounds(this.range.getBounds(), {padding:[36,36],maxZoom:16,animate:false});
  }
  private startMarker?: L.CircleMarker;
  private elapsedTimer: ReturnType<typeof setInterval> | null = null;
  private watchId: number | null = null;
  private startTime: number | null = null;
  private sessionStartedAt: number | null = null;
  private lastAcceptedPosition: AcceptedPosition | null = null;
  private lastDisplayedPosition: AcceptedPosition | null = null;
  private calibrationStartedAt: number | null = null;
  private calibrationFixes = 0;
  private bestCalibrationPosition: AcceptedPosition | null = null;
  private calibrationTimer: ReturnType<typeof setInterval> | null = null;
  private movementConfirmed = false;
  private resizeObserver?: ResizeObserver;
  private resizeFrame?: number;
  private trackingGeneration = 0;
  private destroyed = false;
  private readonly weatherReads = new Subscription();
  private initialPosition?: L.LatLng;
  recoveredRun = false;
  private checkpointAt = 0;
  private recoveredEndedAt: number | null = null;
  private pageHideHandler = () => this.checkpointRun();
  private previousBodyOverflow = '';
  private nativePoll: ReturnType<typeof setInterval> | null = null;
  private nativeReading = false;
  private nativeClientId = '';
  private nativeRouteVersion?: string;
  get distanceUnit() { return distanceUnitLabel(this.profileService?.units() ?? 'metric'); }
  speedValue(kmh: number) { return displaySpeed(kmh, this.profileService?.units() ?? 'metric'); }

  private resizeMap = () => {
    if (this.resizeFrame !== undefined) cancelAnimationFrame(this.resizeFrame);
    this.resizeFrame = requestAnimationFrame(() => {
      if (!this.destroyed) this.map?.invalidateSize({ animate: false });
    });
  };
  private visibilityHandler = () => {
    if (document.visibilityState === 'visible') {
      this.resizeMap();
      this.updateElapsedTime();
      if (this.isPaused()) return;
      if (this.nativeRun?.available) { void this.readNativeRun(); return; }
      if (this.isTracking && !this.isCalibrating) {
        const generation = this.trackingGeneration;
        navigator.geolocation.getCurrentPosition(position => {
          if (generation === this.trackingGeneration) this.handlePosition(position);
        }, () => {}, { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 });
      }
    } else this.checkpointRun();
  };

  private resizeHandler = () => this.resizeMap();

  constructor(
    public authService: AuthService,
    private message: NzMessageService,
    private runningSessionService: RunningSessionService,
    private weatherService: WeatherService,
    private modal: ConfirmationService,
    @Optional() private zone: NgZone | null = null,
    @Optional() private profileService: ProfileService | null = null,
    @Optional() private nativeRun: NativeRunService | null = null,
  ) {}

  ngOnInit(): void {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    document.body.scrollTop = 0;
    document.documentElement.scrollTop = 0;
    this.previousBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    this.restoreRun();
    if (this.nativeRun?.available) void this.restoreNativeRun();
    this.loadWeather();
  }

  ngAfterViewInit(): void {
    if (this.zone) this.zone.runOutsideAngular(() => this.connectMap());
    else this.connectMap();
  }

  private connectMap(): void {
    this.initMap();
    window.addEventListener('resize', this.resizeHandler);
    document.addEventListener('visibilitychange', this.visibilityHandler);
    window.addEventListener('pagehide', this.pageHideHandler);
    if (typeof ResizeObserver !== 'undefined' && this.mapContainer) {
      this.resizeObserver = new ResizeObserver(this.resizeMap);
      this.resizeObserver.observe(this.mapContainer.nativeElement);
    }
    this.resizeMap();
  }

  ngOnDestroy(): void {
    this.cancelHold();
    if (this.nativePoll) clearInterval(this.nativePoll);
    this.checkpointRun();
    this.destroyed = true;
    this.weatherReads.unsubscribe();
    document.body.style.overflow = this.previousBodyOverflow;
    this.resizeObserver?.disconnect();
    if (this.resizeFrame !== undefined) cancelAnimationFrame(this.resizeFrame);
    document.removeEventListener('visibilitychange', this.visibilityHandler);
    window.removeEventListener('pagehide', this.pageHideHandler);
    this.stopTracking(false);
    this.stopElapsedTimer();
    window.removeEventListener('resize', this.resizeHandler);
    this.map?.remove();
    this.map = undefined;
  }

  logout() {
    if (this.isTracking) {
      this.message.warning('Stop the active workout before logging out.');
      return;
    }
    this.authService.logout().subscribe();
  }

  private runPress?: PointerEvent;
  runDragged = false;
  startRunPress(event: PointerEvent) {
    if (!event.isPrimary) return;
    this.runPress = event;
    this.runDragged = false;
  }

  checkRunPress(event: PointerEvent) {
    const start = this.runPress;
    if (!start || start.pointerId !== event.pointerId) return;
    if (Math.hypot(event.clientX - start.clientX, event.clientY - start.clientY) > 9) this.runDragged = true;
    if (event.type === 'pointerup') this.runPress = undefined;
  }

  quickStartRun() {
    if (this.isTracking || this.recoveredRun) return;
    this.startTracking();
  }

  // GPS tracking logic
  startTracking() {
    if (this.isTracking || this.destroyed || this.recoveredRun) return;
    this.mapExpanded.set(false);
    if (this.nativeRun?.available) { void this.startNativeRun(); return; }
    if (!navigator.geolocation) {
      this.message.error('Geolocation is not supported on this device.');
      return;
    }

    this.resetTracking(false);
    const generation = this.trackingGeneration;
    this.isTracking = true;
    this.isCalibrating = true;
    // fullscreen overlay just became visible; map needs to be resized
    this.resizeMap();
    this.runningSessionService.setTrackingActive(true);
    this.calibrationSecondsRemaining = GPS_CALIBRATION_MS / 1000;
    this.statusText.set('Allow location access to start tracking.');

    const locationOptions: PositionOptions = {
      enableHighAccuracy: true,
      maximumAge: 0,
      timeout: 15000,
    };

    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (!this.isTracking || this.destroyed || generation !== this.trackingGeneration) return;

        this.sessionStartedAt = Date.now();
        this.calibrationStartedAt = Date.now();
        this.statusText.set('Calibrating GPS. Keep the phone still.');
        this.startCalibrationTimer();
        this.handlePosition(position);

        this.watchId = navigator.geolocation.watchPosition(
          (pos) => {
            if (generation === this.trackingGeneration) this.handlePosition(pos);
          },
          (err) => {
            if (generation === this.trackingGeneration) this.handleError(err, true);
          },
          locationOptions,
        );
      },
      (err) => {
        if (generation === this.trackingGeneration) this.handleError(err);
      },
      locationOptions,
    );
  }

  async togglePause(): Promise<void> {
    if (!this.isTracking || this.isCalibrating || this.nativeBusy()) return;
    if (this.isPaused()) {
      this.resumeRecoveredRun();
      return;
    }
    if (this.nativeRun?.available) {
      if (!await this.stopNativeRun(false)) return;
      this.recoveredRun = false;
      this.isTracking = true;
      this.runningSessionService.setTrackingActive(true);
    } else {
      this.checkpointRun();
      this.trackingGeneration++;
      if (this.watchId !== null) navigator.geolocation.clearWatch(this.watchId);
      this.watchId = null;
      this.stopElapsedTimer();
    }
    this.startTime = null;
    this.isPaused.set(true);
    this.statusText.set('Run paused');
    vibrate('confirm');
  }

  startHold(): void {
    if (!this.isTracking || this.nativeBusy() || this.holdingEnd()) return;
    this.holdingEnd.set(true);
    this.holdEndTimer = setTimeout(() => {
      this.cancelHold();
      this.confirmStopTracking();
    }, this.holdDurationMs);
  }

  cancelHold(): void {
    clearTimeout(this.holdEndTimer);
    this.holdEndTimer = undefined;
    this.holdingEnd.set(false);
  }

  checkHoldBounds(event: PointerEvent): void {
    if (!this.holdingEnd()) return;
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right ||
        event.clientY < rect.top || event.clientY > rect.bottom) this.cancelHold();
  }

  holdKey(event: KeyboardEvent): void {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    event.preventDefault();
    if (event.type === 'keyup') this.cancelHold();
    else if (!event.repeat) this.startHold();
  }

  confirmStopTracking(): void {
    if (!this.isTracking || this.nativeBusy()) return;
    vibrate('hold');
    this.modal.confirm({
      nzTitle: 'End this run?',
      nzContent: 'Finish and save to keep your route and stats, or discard the run.',
      stats: [{ label: 'Distance', value: this.distanceKm + ' ' + this.distanceUnit }, { label: 'Time', value: this.elapsedDisplay }],
      nzCancelText: this.isPaused() ? 'Keep paused' : 'Keep running',
      secondaryText: 'Finish & save',
      onSecondary: () => this.finishRun(true),
      nzOkText: 'Discard run',
      nzOkDanger: true,
      nzOnOk: () => this.finishRun(false),
    });
  }

  private async finishRun(save: boolean): Promise<boolean> {
    if (!this.isTracking || this.nativeBusy()) return false;
    const owner = this.authService.currentUserId;
    if (this.nativeRun?.available) {
      if (!this.isPaused() && !await this.stopNativeRun(false)) return false;
      if (!save) await this.nativeRun.clear(owner);
      this.isTracking = false;
      this.runningSessionService.setTrackingActive(false);
      if (save) this.saveCompletedSession();
    } else {
      this.stopTracking(save);
    }
    if (!save) this.runningSessionService.clearRunDraft();
    this.recoveredRun = false;
    this.isPaused.set(false);
    this.resetTracking();
    this.resizeMap();
    return true;
  }

  recenter(): void {
    const position = this.marker?.getLatLng() ?? this.initialPosition;
    if (!position || !this.map) return;
    const zoom = Math.max(window.innerWidth <= 900 && !this.isTracking ? 15 : 16, this.map.getZoom());
    const center = this.map.project(position, zoom);
    const panel = this.recordingPanel?.nativeElement.getBoundingClientRect();
    if (panel) {
      const bounds = this.map.getContainer().getBoundingClientRect();
      if (bounds.height <= 500 && bounds.width > bounds.height) center.x += (bounds.right - panel.left) / 2;
      else center.y += (bounds.bottom - panel.top) / 2;
    }
    this.map.setView(this.map.unproject(center, zoom), zoom, { animate: false });
  }

  get hasLocation(): boolean { return !!(this.marker || this.initialPosition); }

  stopTracking(saveSession = true) {
    if (this.nativeRun?.available) {
      if (!this.destroyed && this.isTracking) void this.stopNativeRun(saveSession);
      return;
    }
    const wasTracking = this.isTracking;
    this.trackingGeneration += 1;
    if (this.startTime) {
      this.elapsedSeconds = Math.floor((Date.now() - this.startTime) / 1000);
      this.updateMetrics();
    }
    this.stopCalibrationTimer();
    this.stopElapsedTimer();
    if (this.watchId !== null) {
      navigator.geolocation.clearWatch(this.watchId);
      this.watchId = null;
    }
    if (wasTracking) {
      this.isTracking = false;
      this.isCalibrating = false;
      this.statusText.set('Tracking stopped.');
      this.runningSessionService.setTrackingActive(false);
      if (!this.destroyed) this.resizeMap();
      if (saveSession) {
        this.saveCompletedSession();
      }
    }
  }

  resetTracking(clearStatus = true) {
    this.trackingGeneration += 1;
    if (this.watchId !== null) {
      navigator.geolocation.clearWatch(this.watchId);
      this.watchId = null;
    }

    this.isTracking = false;
    this.distanceMeters = 0;
    this.kilometreTimes = [];
    this.steps = 0;
    this.avgSpeedKmh = 0;
    this.calories = 0;
    this.elapsedSeconds = 0;
    this.stopElapsedTimer();
    this.startTime = null;
    this.sessionStartedAt = null;
    this.lastAcceptedPosition = null;
    this.lastDisplayedPosition = null;
    this.calibrationStartedAt = null;
    this.calibrationFixes = 0;
    this.bestCalibrationPosition = null;
    this.movementConfirmed = false;
    this.calibrationSecondsRemaining = GPS_CALIBRATION_MS / 1000;
    this.gpsAccuracy = undefined;
    this.isCalibrating = false;
    this.runningSessionService.setTrackingActive(false);
    this.stopCalibrationTimer();
    this.isPaused.set(false);
    this.startMarker?.remove();
    this.startMarker = undefined;
    this.polyline?.setLatLngs([]);
    this.polylineCasing?.setLatLngs([]);
    this.routePoints = [];
    this.nativeRouteVersion = undefined;
    this.range?.remove(); this.range = undefined; this.showRange.set(false);
    this.marker?.remove();
    this.marker = undefined;
    if (clearStatus) {
      this.statusText.set('Tap Start to begin tracking.');
    }
  }

  get distanceKm(): string {
    return displayDistance(this.distanceMeters, this.profileService?.units() ?? 'metric').toFixed(2);
  }

  get paceDisplay(): string {
    const distance = displayDistance(this.distanceMeters, this.profileService?.units() ?? 'metric');
    if (!distance || !this.elapsedSeconds) return '—';
    const seconds = Math.round(this.elapsedSeconds / distance);
    return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
  }

  get elapsedDisplay(): string {
    const total = this.elapsedSeconds;
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    if (h > 0) {
      return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    }
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  private startElapsedTimer() {
    this.stopElapsedTimer();
    this.elapsedTimer = setInterval(() => this.updateElapsedTime(), 1000);
  }

  private updateElapsedTime() {
    if (!this.startTime || !this.isTracking || this.destroyed) return;
    const update = () => {
      this.elapsedSeconds = Math.floor((Date.now() - this.startTime!) / 1000);
      this.updateMetrics();
      if (Date.now() - this.checkpointAt >= 5000) this.checkpointRun();
    };
    if (this.zone) this.zone.run(update); else update();
  }

  private stopElapsedTimer() {
    if (this.elapsedTimer) {
      clearInterval(this.elapsedTimer);
      this.elapsedTimer = null;
    }
  }

  get avgSpeedDisplay(): string {
    return this.speedValue(this.avgSpeedKmh).toFixed(1);
  }

  get caloriesDisplay(): string {
    return this.calories.toFixed(0);
  }

  private initMap() {
    const container = this.mapContainer?.nativeElement;
    if (!container) return;

    this.map = L.map(container, { zoomControl: false, attributionControl: false }).setView(this.initialPosition ?? [44.4268, 26.1025], 16);
    if (window.innerWidth <= 900) {
      this.map.setZoom(15, { animate:false });
      L.control.scale({position:'bottomleft', imperial:false, maxWidth:82}).addTo(this.map);
    }
    const tiles = L.tileLayer(MAP_TILE_URL, MAP_TILE_OPTIONS);
    this.tiles = tiles;
    tiles.on('load', () => {
      this.mapUnavailable.set(!tiles.getContainer()?.querySelector('.leaflet-tile-loaded'));
    }).addTo(this.map);

    this.polylineCasing = L.polyline(this.routePoints, { color: '#16325b', weight: 9, opacity: .6, interactive: false }).addTo(this.map);
    this.polyline = L.polyline(this.routePoints, { color: '#3987ff', weight: 5, opacity: 1, interactive: false }).addTo(this.map);
    this.drawStartMarker();
    if (this.initialPosition && !this.isTracking && !this.recoveredRun) this.updateMarker(this.initialPosition, false);
    this.resizeMap();
  }

  private handlePosition(pos: GeolocationPosition) {
    if (!this.isTracking || this.isPaused() || this.destroyed) return;
    const { latitude, longitude, accuracy } = pos.coords;
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude) ||
        Math.abs(latitude) > 90 || Math.abs(longitude) > 180 ||
        !Number.isFinite(accuracy) || accuracy < 0) return;
    const point = L.latLng(latitude, longitude);
    const now = Date.now();
    const timestamp = Math.min(pos.timestamp || now, now);
    this.gpsAccuracy = accuracy;

    if (this.isCalibrating) {
      this.handleCalibrationFix(point, timestamp, accuracy);
      return;
    }

    this.updateLivePosition(point, timestamp, accuracy);

    if (accuracy > GPS_MAX_ACCURACY_METERS) {
      this.statusText.set(`Weak GPS signal (~${Math.round(accuracy)}m). Waiting for a better fix.`);
      return;
    }

    const previous = this.lastAcceptedPosition;
    if (!previous) {
      this.acceptPosition(point, timestamp, accuracy, false);
      return;
    }

    const elapsedSeconds = (timestamp - previous.timestamp) / 1000;
    if (elapsedSeconds < 1) return;

    const segmentMeters = this.haversineMeters(previous.point, point);
    const noiseThreshold = Math.max(3, Math.min(8, (accuracy + previous.accuracy) * 0.2));

    if (segmentMeters < noiseThreshold) {
      this.statusText.set(`GPS stable. Accuracy ~${Math.round(accuracy)}m.`);
      return;
    }

    const segmentSpeedKmh = (segmentMeters / elapsedSeconds) * 3.6;
    const maxPlausibleSpeedKmh = 25;
    const reportedSpeedKmh =
      pos.coords.speed !== null && Number.isFinite(pos.coords.speed)
        ? pos.coords.speed * 3.6
        : null;

    const reportedSpeedLooksWrong =
      reportedSpeedKmh !== null &&
      reportedSpeedKmh > maxPlausibleSpeedKmh * 1.5 &&
      segmentSpeedKmh > maxPlausibleSpeedKmh * 0.75;

    if (segmentSpeedKmh > maxPlausibleSpeedKmh || reportedSpeedLooksWrong) {
      this.statusText.set('GPS jump ignored. Rechecking your position...');
      return;
    }

    this.movementConfirmed = true;

    if (this.kilometreTimes && this.startTime !== null) {
      const start = Math.max(0, (previous.timestamp - this.startTime) / 1000);
      const end = Math.max(start, (timestamp - this.startTime) / 1000);
      recordKilometres(this.kilometreTimes, this.distanceMeters, this.distanceMeters + segmentMeters, start, end);
    }
    this.distanceMeters += segmentMeters;
    this.acceptPosition(point, timestamp, accuracy, true);
    this.updateMetrics();
    this.statusText.set(`Run tracking active. Accuracy ~${Math.round(accuracy)}m.`);
  }

  private handleError(err: GeolocationPositionError, fromWatch = false) {
    if (!this.isTracking || this.destroyed) return;
    // A watch remains alive after a timeout/unavailable fix. Keep the session so
    // a brief tunnel, screen lock or radio interruption cannot discard the run.
    if (fromWatch && err.code !== 1) {
      this.statusText.set('GPS signal interrupted. Your run is still recording; waiting for a new fix.');
      return;
    }
    this.trackingGeneration += 1;
    this.stopCalibrationTimer();
    this.stopElapsedTimer();
    if (this.watchId !== null) {
      navigator.geolocation.clearWatch(this.watchId);
      this.watchId = null;
    }
    this.isTracking = false;
    this.isCalibrating = false;
    this.runningSessionService.setTrackingActive(false);
    this.resizeMap();
    if (this.startTime && this.routePoints.length) {
      this.elapsedSeconds = Math.floor((Date.now() - this.startTime) / 1000);
      this.updateMetrics();
      this.saveCompletedSession();
    }

    if (err.code === err.PERMISSION_DENIED) {
      this.statusText.set('Location permission denied.');
      this.message.error('Location permission denied. Please enable it and try again.');
      return;
    }

    if (err.code === err.TIMEOUT) {
      this.statusText.set('GPS signal timed out.');
      this.message.error('GPS signal timed out. Move outdoors and try again.');
      return;
    }

    this.statusText.set('GPS position unavailable.');
    this.message.error('Unable to get location. Please try again.');
  }

  private updateMetrics() {
    if (!this.startTime) return;
    const elapsedSeconds = (Date.now() - this.startTime) / 1000;
    if (elapsedSeconds <= 0) return;

    const distanceKm = this.distanceMeters / 1000;
    this.avgSpeedKmh = distanceKm / (elapsedSeconds / 3600);

    const strideMeters = 1.2;
    this.steps = Math.floor(this.distanceMeters / strideMeters);

    const kcalPerKm = 60;
    this.calories = distanceKm * kcalPerKm;
  }

  private saveCompletedSession() {
    const userId = this.authService.currentUserId;
    if (!userId || !this.sessionStartedAt) {
      this.sessionStartedAt = null;
      return;
    }

    const session = this.sessionSnapshot(this.recoveredEndedAt ?? Date.now());
    // saveSession writes the finished record locally before starting its upload.
    const saved = this.runningSessionService.saveSession(session, true);
    this.finishedRun.set(session);
    this.recoveredRun = false;
    this.recoveredEndedAt = null;
    this.sessionStartedAt = null;
    saved.subscribe({
      next: saved => {
        this.message.success(saved.id?.startsWith('r_') ? 'Saved on this device. Syncs when you reconnect.' : 'Workout saved in History.');
        if (this.nativeRun?.available && this.runningSessionService.isDurablySaved(saved)) void this.nativeRun.clear(userId);
      },
      error: () => this.message.error('Could not upload your session. It is saved on this device.'),
    });
  }

  private sessionSnapshot(endedAt = Date.now()): Omit<RunningSession, 'id'> {
    return {
      userId: this.authService.currentUserId!, mode: 'running',
      ...(this.nativeClientId ? { clientId: this.nativeClientId } : {}),
      startedAt: new Date(this.sessionStartedAt!).toISOString(), endedAt: new Date(endedAt).toISOString(),
      durationSeconds: Math.max(1, this.elapsedSeconds), distanceMeters: this.distanceMeters,
      ...(this.kilometreTimes ? { kilometreTimes: [...this.kilometreTimes] } : {}),
      steps: this.steps, averageSpeedKmh: Number(this.avgSpeedKmh.toFixed(1)),
      calories: Math.round(this.calories), route: this.routePoints,
    };
  }

  private checkpointRun(): void {
    if (!this.isTracking || this.isCalibrating || !this.startTime || !this.sessionStartedAt) return;
    this.elapsedSeconds = Math.floor((Date.now() - this.startTime) / 1000);
    this.updateMetrics();
    this.runningSessionService.checkpointRun(this.sessionSnapshot());
    this.checkpointAt = Date.now();
  }

  restoreRun(): void {
    const draft = this.runningSessionService.recoverRun();
    if (!draft) return;
    const session = draft.session;
    this.nativeClientId = session.clientId ?? '';
    this.sessionStartedAt = Date.parse(session.startedAt);
    this.recoveredEndedAt = Date.parse(session.endedAt);
    this.elapsedSeconds = session.durationSeconds;
    this.distanceMeters = session.distanceMeters;
    this.kilometreTimes = validKilometreTimes(session) ? session.kilometreTimes?.slice() : undefined;
    this.steps = session.steps;
    this.avgSpeedKmh = session.averageSpeedKmh;
    this.calories = session.calories;
    this.routePoints = session.route ?? [];
    const last = this.routePoints.at(-1);
    if (last) this.initialPosition = L.latLng(last[0], last[1]);
    this.recoveredRun = true;
    this.statusText.set('Your recorded run is safe. Resume or save it.');
  }

  resumeRecoveredRun(): void {
    if ((!this.recoveredRun && !this.isPaused()) || this.destroyed || this.nativeBusy()) return;
    if (this.nativeRun?.available) { void this.startNativeRun(true); return; }
    if (!navigator.geolocation) return;
    this.isPaused.set(false);
    this.recoveredRun = false;
    this.recoveredEndedAt = null;
    this.isTracking = true;
    this.startTime = Date.now() - this.elapsedSeconds * 1000;
    // A fresh GPS anchor excludes the unrecorded gap from distance.
    this.lastAcceptedPosition = null;
    this.lastDisplayedPosition = null;
    this.runningSessionService.setTrackingActive(true);
    this.startElapsedTimer();
    this.resizeMap();
    this.statusText.set('Run resumed. Waiting for GPS…');
    const generation = ++this.trackingGeneration;
    this.watchId = navigator.geolocation.watchPosition(position => {
      if (generation === this.trackingGeneration) this.handlePosition(position);
    }, error => {
      if (generation === this.trackingGeneration) this.handleError(error, true);
    }, { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 });
    this.checkpointRun();
    vibrate('confirm');
  }

  saveRecoveredRun(): void {
    if (this.recoveredRun) this.saveCompletedSession();
  }

  private async restoreNativeRun(): Promise<void> {
    const generation = this.trackingGeneration;
    const owner = this.authService.currentUserId;
    try {
      const snapshot = await this.nativeRun!.snapshot(owner);
      if (this.destroyed || generation !== this.trackingGeneration || snapshot.session?.userId !== owner) return;
      // Never resurrect a checkpoint already acknowledged in local history.
      if (this.runningSessionService.hasSavedRun(snapshot.session)) {
        await this.nativeRun!.clear(owner);
        this.runningSessionService.clearRunDraft();
        this.resetTracking(false);
        this.recoveredRun = false;
        this.recoveredEndedAt = null;
        return;
      }
      this.applyNativeRun(snapshot);
      if (snapshot.active) this.startNativePolling();
    } catch { this.message.warning('Could not read the native run. Your browser checkpoint is still available.'); }
  }

  private async startNativeRun(resume = false): Promise<void> {
    const wasPaused = this.isPaused();
    this.nativeBusy.set(true);
    this.isPaused.set(false);
    if (!resume) this.resetTracking(false);
    const generation = ++this.trackingGeneration;
    const owner = this.authService.currentUserId;
    this.isTracking = true; this.isCalibrating = !resume; this.recoveredRun = false;
    this.runningSessionService.setTrackingActive(true);
    this.statusText.set('Allow precise location access to record your route.');
    this.resizeMap();
    if (!resume) {
      this.sessionStartedAt = Date.now(); this.nativeClientId = 'r_' + crypto.randomUUID();
    }
    const seed = this.sessionSnapshot(); seed.durationSeconds = resume ? this.elapsedSeconds : 0;
    try {
      await this.nativeRun!.start(seed);
      if (this.destroyed || generation !== this.trackingGeneration) return;
      if (resume) vibrate('confirm');
      this.startNativePolling();
      await this.readNativeRun();
    } catch (error) {
      if (this.destroyed || generation !== this.trackingGeneration) return;
      this.isTracking = wasPaused; this.isCalibrating = false; this.recoveredRun = resume && !wasPaused;
      this.isPaused.set(wasPaused);
      this.runningSessionService.setTrackingActive(wasPaused);
      this.statusText.set('Location access is needed to start a run.');
      this.message.error(error instanceof Error ? error.message : 'Could not start native tracking.');
    } finally { this.nativeBusy.set(false); }
  }

  private startNativePolling(): void {
    if (this.nativePoll) clearInterval(this.nativePoll);
    this.nativePoll = setInterval(() => {
      if (!document.hidden) void this.readNativeRun();
    }, 1000);
  }

  private async readNativeRun(): Promise<void> {
    if (!this.nativeRun?.available || this.isPaused() || this.nativeReading || this.destroyed) return;
    const generation = this.trackingGeneration;
    const owner = this.authService.currentUserId;
    this.nativeReading = true;
    try {
      const cursor = this.nativeRouteVersion ? {version: this.nativeRouteVersion, points: this.routePoints} : undefined;
      const snapshot = await this.nativeRun.snapshot(owner, cursor);
      if (this.destroyed || generation !== this.trackingGeneration || snapshot.session?.userId !== owner) return;
      const update = () => this.applyNativeRun(snapshot);
      if (this.zone) this.zone.run(update); else update();
    } catch {
      // The service continues recording. Recover the complete route on the next poll.
      if (generation === this.trackingGeneration) this.nativeRouteVersion = undefined;
    }
    finally { this.nativeReading = false; }
  }

  private applyNativeRun(snapshot: NativeRunSnapshot): void {
    const session = snapshot.session;
    if (!session) return;
    const previousCount = this.routePoints.length;
    const appendedOne = !!snapshot.routeVersion && this.nativeRouteVersion === snapshot.routeVersion &&
      session.route?.length === previousCount + 1;
    this.nativeRouteVersion = snapshot.routeVersion;
    this.nativeClientId = session.clientId ?? this.nativeClientId;
    this.sessionStartedAt = Date.parse(session.startedAt); this.recoveredEndedAt = snapshot.active ? null : Date.parse(session.endedAt);
    this.startTime = Date.now() - session.durationSeconds * 1000;
    this.elapsedSeconds = session.durationSeconds; this.distanceMeters = session.distanceMeters;
    this.kilometreTimes = session.kilometreTimes;
    this.steps = session.steps; this.avgSpeedKmh = session.averageSpeedKmh; this.calories = session.calories;
    const oldLast = this.routePoints.at(-1);
    const nextLast = session.route?.at(-1);
    const routeChanged = this.routePoints.length !== (session.route?.length ?? 0) || oldLast?.[0] !== nextLast?.[0] || oldLast?.[1] !== nextLast?.[1];
    this.routePoints = session.route ?? []; this.gpsAccuracy = session.gpsAccuracy;
    this.isTracking = snapshot.active; this.recoveredRun = !snapshot.active;
    this.isCalibrating = snapshot.active && this.routePoints.length === 0;
    this.runningSessionService.setTrackingActive(snapshot.active);
    if (!snapshot.active || Date.now() - this.checkpointAt >= 5000) {
      this.runningSessionService.checkpointRun(session);
      this.checkpointAt = Date.now();
    }
    this.statusText.set(session.trackingError ?? (snapshot.active ? this.isCalibrating ? 'Waiting for an accurate GPS position…' : 'Recording your run, including while the screen is locked.' : 'Your recorded run is safe. Resume or save it.'));
    const last = this.routePoints.at(-1);
    if (last && routeChanged) {
      this.drawStartMarker();
      this.initialPosition = L.latLng(last[0], last[1]); this.updateMarker(this.initialPosition, true);
      if (appendedOne && previousCount > 0) {
        this.polyline?.addLatLng(last);
        this.polylineCasing?.addLatLng(last);
      } else {
        this.polyline?.setLatLngs(this.routePoints);
        this.polylineCasing?.setLatLngs(this.routePoints);
      }
    }
    if (!snapshot.active && this.nativePoll) { clearInterval(this.nativePoll); this.nativePoll = null; }
  }

  private async stopNativeRun(save: boolean): Promise<boolean> {
    if (this.nativeBusy()) return false;
    this.nativeBusy.set(true);
    const generation = ++this.trackingGeneration;
    try {
      const snapshot = await this.nativeRun!.stop(this.authService.currentUserId);
      if (this.destroyed || generation !== this.trackingGeneration || !snapshot.session) return false;
      this.applyNativeRun({ ...snapshot, active: false });
      if (save) this.saveCompletedSession();
      return true;
    } catch {
      this.message.error('Could not stop the run. Please try again.');
      return false;
    } finally { this.nativeBusy.set(false); }
  }

  private handleCalibrationFix(point: L.LatLng, timestamp: number, accuracy: number) {
    if (!this.bestCalibrationPosition || accuracy < this.bestCalibrationPosition.accuracy) {
      this.bestCalibrationPosition = { point, timestamp, accuracy };
      this.updateMarker(point, false);
    }

    if (accuracy > GPS_CALIBRATION_MAX_ACCURACY_METERS) {
      this.statusText.set(`Calibrating GPS. Accuracy is ~${Math.round(accuracy)}m.`);
      return;
    }

    this.calibrationFixes += 1;
    const elapsedMs = this.calibrationStartedAt ? Date.now() - this.calibrationStartedAt : 0;
    const hasEnoughTime = elapsedMs >= GPS_CALIBRATION_MS;
    const hasEnoughFixes = this.calibrationFixes >= GPS_REQUIRED_FIXES;

    if (!hasEnoughTime || !hasEnoughFixes) {
      this.updateCalibrationStatus();
      return;
    }

    this.completeCalibration({ point, timestamp, accuracy });
  }

  private completeCalibration(position: AcceptedPosition) {
    this.isCalibrating = false;
    this.stopCalibrationTimer();
    this.startTime = Date.now();
    this.sessionStartedAt = this.startTime;
    this.elapsedSeconds = 0;
    this.startElapsedTimer();
    this.lastAcceptedPosition = position;
    this.lastDisplayedPosition = position;
    this.movementConfirmed = false;
    this.updateMarker(position.point, true);
    this.polyline?.setLatLngs([position.point]);
    this.polylineCasing?.setLatLngs([position.point]);
    this.routePoints = [[position.point.lat, position.point.lng]];
    this.drawStartMarker();
    this.checkpointRun();
    this.statusText.set(
      position.accuracy <= GPS_CALIBRATION_MAX_ACCURACY_METERS
        ? `GPS ready. Accuracy ~${Math.round(position.accuracy)}m.`
        : `Tracking started with a weak signal (~${Math.round(position.accuracy)}m).`,
    );
  }

  private acceptPosition(
    point: L.LatLng,
    timestamp: number,
    accuracy: number,
    extendPath: boolean,
  ) {
    this.lastAcceptedPosition = { point, timestamp, accuracy };
    this.lastDisplayedPosition = { point, timestamp, accuracy };
    this.updateMarker(point, true);
    if (extendPath) {
      this.polyline?.addLatLng(point);
      this.polylineCasing?.addLatLng(point);
      this.routePoints.push([point.lat, point.lng]);
    } else if (!this.routePoints.length) {
      this.polyline?.setLatLngs([point]);
      this.polylineCasing?.setLatLngs([point]);
      this.routePoints = [[point.lat, point.lng]];
    }
    this.checkpointRun();
  }

  private updateLivePosition(point: L.LatLng, timestamp: number, accuracy: number) {
    if (accuracy > GPS_MARKER_MAX_ACCURACY_METERS) return;

    const previous = this.lastDisplayedPosition;
    if (previous) {
      const elapsedSeconds = Math.max((timestamp - previous.timestamp) / 1000, 0.5);
      const distanceMeters = this.haversineMeters(previous.point, point);
      const displaySpeedKmh = (distanceMeters / elapsedSeconds) * 3.6;
      const maxDisplaySpeedKmh = 45;
      const significantJump = distanceMeters > Math.max(25, accuracy + previous.accuracy);

      if (significantJump && displaySpeedKmh > maxDisplaySpeedKmh) {
        return;
      }
    }

    this.lastDisplayedPosition = { point, timestamp, accuracy };
    this.updateMarker(point, true);
  }

  private drawStartMarker(): void {
    const start = this.routePoints[0];
    if (!start || !this.map || this.startMarker) return;
    this.startMarker = L.circleMarker(start, { radius: 5, weight: 3, color: '#3987ff', fillColor: '#172333', fillOpacity: 1, interactive: false }).addTo(this.map);
  }

  private updateMarker(point: L.LatLng, followPosition: boolean) {
    if (!this.marker && this.map) {
      this.marker = L.marker(point, {
        interactive: false, keyboard: false,
        icon: L.divIcon({ className: 'runner-position', iconSize: [19, 19], iconAnchor: [9.5, 9.5] }),
      }).addTo(this.map);
      this.recenter();
      return;
    }

    this.marker?.setLatLng(point);
    if (this.range) this.drawRange();
    if (followPosition && this.map && !this.map.getBounds().pad(-0.2).contains(point)) {
      this.recenter();
    }
  }

  private startCalibrationTimer() {
    this.stopCalibrationTimer();
    this.calibrationTimer = setInterval(() => this.updateCalibrationStatus(), 250);
  }

  private updateCalibrationStatus() {
    if (!this.isCalibrating || !this.calibrationStartedAt) return;

    const elapsedMs = Date.now() - this.calibrationStartedAt;
    const remainingMs = Math.max(0, GPS_CALIBRATION_MS - elapsedMs);
    this.calibrationSecondsRemaining = Math.ceil(remainingMs / 1000);

    if (remainingMs > 0) {
      this.statusText.set(`Calibrating GPS. Keep still for ${this.calibrationSecondsRemaining}s.`);
      return;
    }

    if (this.calibrationFixes < GPS_REQUIRED_FIXES) {
      this.statusText.set('Calibrating GPS. Waiting for a stable signal...');
    }

    if (elapsedMs >= GPS_CALIBRATION_TIMEOUT_MS && this.bestCalibrationPosition &&
        this.bestCalibrationPosition.accuracy <= GPS_MAX_ACCURACY_METERS) {
      this.completeCalibration(this.bestCalibrationPosition);
    }
  }

  private stopCalibrationTimer() {
    if (this.calibrationTimer) {
      clearInterval(this.calibrationTimer);
      this.calibrationTimer = null;
    }
  }

  private haversineMeters(a: L.LatLng, b: L.LatLng) {
    const toRad = (value: number) => (value * Math.PI) / 180;
    const earthRadius = 6371000;

    const dLat = toRad(b.lat - a.lat);
    const dLon = toRad(b.lng - a.lng);
    const lat1 = toRad(a.lat);
    const lat2 = toRad(b.lat);

    const sinDLat = Math.sin(dLat / 2);
    const sinDLon = Math.sin(dLon / 2);

    const c = 2 * Math.atan2(
      Math.sqrt(sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLon * sinDLon),
      Math.sqrt(1 - sinDLat * sinDLat - Math.cos(lat1) * Math.cos(lat2) * sinDLon * sinDLon),
    );

    return earthRadius * c;
  }

  // gets weather for current location (GPS), wherever the phone is
  private loadWeather() {
    this.weatherLoading = true;
    this.weatherError = '';

    if (!navigator.geolocation) {
      this.loadWeatherForFallbackCity();
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (this.destroyed) return;
        const { latitude, longitude } = position.coords;
        this.initialPosition = L.latLng(latitude, longitude);
        if (this.map && !this.isTracking) {
          this.map.setView([latitude, longitude], window.innerWidth <= 900 && !this.isTracking ? 15 : 17);
          if (!this.recoveredRun) this.updateMarker(this.initialPosition, false);
        }
        this.weatherReads.add(this.weatherService.getWeatherByCoords(latitude, longitude).subscribe({
          next: (summary) => {
            this.weather = summary;
            this.weatherLoading = false;
          },
          error: () => {
            this.weatherError = 'Unable to load weather right now.';
            this.weatherLoading = false;
          },
        }));
      },
      () => { if (!this.destroyed) this.loadWeatherForFallbackCity(); },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 5 * 60 * 1000 },
    );
  }

  private loadWeatherForFallbackCity() {
    this.weatherReads.add(this.weatherService.getCityWeather(WEATHER_FALLBACK_CITY).subscribe({
      next: (summary) => {
        this.weather = summary;
        this.weatherLoading = false;
      },
      error: () => {
        this.weatherError = 'Unable to load weather right now.';
        this.weatherLoading = false;
      },
    }));
  }

  uvLabel(uv: number): string {
    if (uv < 3) return 'Low';
    if (uv < 6) return 'Moderate';
    if (uv < 8) return 'High';
    if (uv < 11) return 'Very high';
    return 'Extreme';
  }

  get scoreTone(): 'great' | 'ok' | 'poor' {
    if (!this.weather) return 'ok';
    if (this.weather.score >= 80) return 'great';
    if (this.weather.score < 50) return 'poor';
    return 'ok';
  }

  get shouldShowIndoorCta(): boolean {
    return !!this.weather?.willRain;
  }

  get weatherTheme(): 'rain' | 'sun' | 'neutral' {
    if (!this.weather) return 'neutral';
    if (this.weather.willRain) return 'rain';
    if ([0, 1, 2].includes(this.weather.weatherCode)) return 'sun';
    return 'neutral';
  }

  toggleWeatherDetails() {
    this.weatherExpanded = !this.weatherExpanded;
    this.resizeMap();
  }

  toggleActivityDetails() {
    this.activityExpanded = !this.activityExpanded;
    this.resizeMap();
  }

  blockNavigation(event: Event) {
    if (!this.isTracking) return;
    event.preventDefault();
    event.stopPropagation();
    this.message.warning('Stop the active workout before leaving this page.');
  }

  canLeaveRunning(): boolean {
    if (!this.isTracking) return true;
    this.message.warning('Stop the active workout before leaving this page.');
    return false;
  }
}
