import { romanian } from '../../../i18n/language';
import {
  Component,
  computed,
  DestroyRef,
  ElementRef,
  HostListener,
  inject,
  input,
  model,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { interval } from 'rxjs';
import { isWorkoutSession } from '../../../core/utils/workout-kind';
import { WorkoutService } from '../../../core/services/workout.service';
import { RunningSessionService } from '../../../core/services/running-session.service';
import { ActivityDay, activityYear } from '../../../core/utils/activity-calendar';
import { localDateKey } from '../../../core/utils/weight-progress';

@Component({
  selector: 'app-activity-calendar',
  standalone: true,
  imports: [RouterLink, DatePipe],
  templateUrl: './activity-calendar.component.html',
  styleUrl: './activity-calendar.component.scss',
})
export class ActivityCalendarComponent implements OnInit {
  private readonly workouts = inject(WorkoutService);
  private readonly running = inject(RunningSessionService);
  private readonly destroyRef = inject(DestroyRef);
  readonly picker = viewChild<ElementRef<HTMLDetailsElement>>('picker');
  readonly today = signal(new Date());
  readonly period = model(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  readonly pickerYear = signal(this.today().getFullYear());
  readonly selectedKey = model(localDateKey(this.today()));
  readonly loading = input(false);
  readonly failed = input(false);
  readonly weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  readonly monthNames = Array.from({ length: 12 }, (_, index) =>
    new Date(2026, index, 1).toLocaleDateString(romanian ? 'ro-RO' : 'en-GB', { month: 'short' }),
  );
  readonly calendar = computed(() =>
    activityYear(
      this.workouts.workouts(),
      this.running.sessions(),
      this.period().getFullYear(),
      this.today(),
    ),
  );
  // Use 32 vertices even for short months so the browser can interpolate the two curves.
  readonly lifetime = computed(()=>this.workouts.workouts().filter(isWorkoutSession).length);
  readonly sessionTrend = computed(() => {
    const days = this.month().days.filter(day => day.state !== 'future');
    let total = 0;
    const counts = [0, ...days.map(day => total += day.sessions.length)];
    const peak = Math.max(4, total);
    const path = Array.from({length: 32}, (_, i) => {
      const day = Math.min(i, days.length);
      return (i ? 'L' : 'M') + (4 + 312 * day / Math.max(1, days.length)) + ' ' + (54 - 48 * counts[day] / peak);
    }).join(' ');
    return {path, total, last: days.length};
  });
  readonly month = computed(() => this.calendar().months[this.period().getMonth()]);
  readonly selectedDay = computed(
    () => this.month().days.find((day) => day.key === this.selectedKey()) ?? this.month().days[0],
  );
  readonly currentPeriod = computed(
    () =>
      this.period().getFullYear() === this.today().getFullYear() &&
      this.period().getMonth() === this.today().getMonth(),
  );
  readonly monthLabel = computed(() =>
    this.period().toLocaleDateString(romanian ? 'ro-RO' : 'en-GB', { month: 'long', year: 'numeric' }),
  );

  ngOnInit(): void {
    interval(60_000)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        if (localDateKey() !== localDateKey(this.today())) this.today.set(new Date());
      });
  }
  selectMonth(year: number, index: number): void {
    if (
      year < 1970 ||
      year * 12 + index > this.today().getFullYear() * 12 + this.today().getMonth()
    )
      return;
    this.period.set(new Date(year, index, 1));
    this.pickerYear.set(year);
    this.selectedKey.set(
      this.currentPeriod() ? localDateKey(this.today()) : localDateKey(this.period()),
    );
    this.closePicker();
  }
  shiftMonth(offset: number): void {
    const next = new Date(this.period().getFullYear(), this.period().getMonth() + offset, 1);
    this.selectMonth(next.getFullYear(), next.getMonth());
  }
  closePicker(): void {
    const picker = this.picker()?.nativeElement;
    if (picker) picker.open = false;
  }
  @HostListener('document:click', ['$event']) outsidePicker(event: MouseEvent): void {
    const picker = this.picker()?.nativeElement;
    if (picker?.open && !picker.contains(event.target as Node)) this.closePicker();
  }
  escapePicker(event: Event): void {
    event.preventDefault();
    this.closePicker();
    this.picker()?.nativeElement.querySelector('summary')?.focus();
  }
  emptyDayLabel(): string {
    if (this.failed()) return 'Activity unavailable';
    return this.loading() ? 'Updating activity…' : 'No training logged';
  }
  dayDescription(day: ActivityDay): string {
    return `${day.label}${day.today ? ' · Today' : ''} · ${day.state === 'future' ? 'Upcoming day' : day.sessions.length ? day.sessions.join(', ') : this.emptyDayLabel()}`;
  }
  onDayKey(event: KeyboardEvent, day: ActivityDay): void {
    const step: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -7,
      ArrowDown: 7,
    };
    let index = day.number - 1;
    if (event.key in step) index += step[event.key];
    else if (event.key === 'Home') index = 0;
    else if (event.key === 'End') index = this.month().days.length - 1;
    else return;
    event.preventDefault();
    const target = this.month().days[Math.max(0, Math.min(this.month().days.length - 1, index))];
    this.selectedKey.set(target.key);
    (event.currentTarget as HTMLElement).parentElement
      ?.querySelector<HTMLButtonElement>(`[data-date="${target.key}"]`)
      ?.focus();
  }
}
