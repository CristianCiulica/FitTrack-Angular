import { Component, ElementRef, afterNextRender, inject, signal, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { FitnessArt } from '../onboarding/fitness-art';

@Component({
  selector: 'ft-welcome-tour',
  imports: [FitnessArt],
  template: `
    <dialog #tour class="ft-tour" aria-labelledby="tour-heading" aria-describedby="tour-details"
      (cancel)="finish()" (keydown.arrowleft)="move(-1)" (keydown.arrowright)="move(1)">
      <header>
        <span>FitTrack · {{ index() + 1 }} of {{ stops.length }}</span>
        <button type="button" (click)="finish()">Skip tour</button>
      </header>
      <div aria-live="polite" aria-atomic="true">
        @for (stop of [stops[index()]]; track stop.icon) {
          <section animate.enter="ft-tour-enter">
            <ft-fitness-art [stage]="stop.icon" />
            <h2 id="tour-heading">{{ stop.title }}</h2>
            <p id="tour-details">{{ stop.copy }}</p>
          </section>
        }
      </div>
      <nav aria-label="Tour topics">
        @for (stop of stops; track stop.icon; let i = $index) {
          <button type="button" [attr.aria-current]="i === index() ? 'step' : null" (click)="index.set(i)">
            <svg class="m-symbol" viewBox="0 0 24 24" aria-hidden="true"><use [attr.href]="'images/rounded.svg#' + stop.icon"/></svg>
            {{ stop.name }}
          </button>
        }
      </nav>
      <footer>
        @if (index()) { <button type="button" (click)="move(-1)">Back</button> }
        <button type="button" class="ft-next" autofocus (click)="next()">{{ index() === stops.length - 1 ? 'Explore FitTrack' : 'Next' }}</button>
      </footer>
      @if (index() === stops.length - 1) {
        <button class="ft-plan-link" type="button" (click)="plan()">Open Push Pull Legs</button>
      }
    </dialog>
  `
})
export class WelcomeTour {
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('tour');
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private key = '';
  readonly index = signal(0);
  readonly stops = [
    { icon: 'home', name: 'Home', title: 'Your day at a glance', copy: 'Follow your activity rings, log water and check your meals. Tap a date to look back at another day.' },
    { icon: 'history', name: 'History', title: 'See how far you’ve come', copy: 'Find past workouts and runs by month. Open any session to review the details.' },
    { icon: 'workout', name: 'Workout', title: 'Start your first session', copy: 'Pick a routine or build your own. Log sets and reps as you go, with a timer for every rest.' },
    { icon: 'run', name: 'Run', title: 'Take your workout outside', copy: 'Tap Start run and allow location access to record your route, distance and pace.' },
    { icon: 'apple', name: 'Nutrition', title: 'Keep track of meals', copy: 'Search for foods or scan a barcode. Your diary shows how much energy, protein, carbs and fat you’ve logged.' },
  ];

  constructor() {
    // Only the successful mobile setup navigates with this flag. Existing accounts never see a prompt.
    afterNextRender(() => {
      if (!history.state?.fitTrackWelcome || !this.auth.currentUserId) return;
      this.key = 'fittrack.tour.v1.' + this.auth.currentUserId;
      try { if (localStorage.getItem(this.key)) return; } catch { /* private browsing */ }
      this.dialog().nativeElement.showModal();
    });
  }

  move(delta: number) {
    this.index.update(i => Math.max(0, Math.min(this.stops.length - 1, i + delta)));
  }

  next() {
    if (this.index() === this.stops.length - 1) this.finish();
    else this.move(1);
  }

  finish() {
    this.dialog().nativeElement.close();
    try { localStorage.setItem(this.key, 'done'); } catch { /* private browsing */ }
    if (history.state?.fitTrackWelcome) {
      history.replaceState({ ...history.state, fitTrackWelcome: false }, '');
    }
  }

  plan() {
    this.finish();
    this.router.navigate(['/start-workout'], { queryParams: { plan: 'push-pull-legs' } });
  }
}
