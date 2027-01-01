import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { Auth } from '@angular/fire/auth';
import { RouterLink } from '@angular/router';
import { retry, timer } from 'rxjs';
import { FoodEntry, NutritionRecord } from '../../core/models/nutrition.model';
import { ApiService } from '../../core/services/api.service';
import { ProfileService } from '../../core/services/profile.service';
import { profileCalorieTarget } from '../../core/utils/nutrition-target';
import { DiaryCache, mergeDiary } from '../nutrition/diary-cache';
import { MacroSummaryComponent } from '../nutrition/macro-summary.component';
import { summarize } from '../nutrition/nutrition-math';

@Component({
  selector: 'app-diary-summary',
  host: { '[class.data-pending]': '!entries() && !unavailable()' },
  imports: [DatePipe, DecimalPipe, RouterLink, MacroSummaryComponent],
  template: `
    <div class="line">
      <h2>Nutrition</h2>
      <a routerLink="/nutrition" [queryParams]="{ date: date() }"
        >{{ entries()?.length ? 'View diary' : 'Add food' }} ›</a
      >
    </div>
    <div role="status">
      <span>{{ date() | date: 'EEE, d MMM' }}</span>
      @if (entries(); as items) {
        @if (items.length) {
          · {{ items.length }} {{ items.length === 1 ? 'entry' : 'entries' }}
        } @else {
          · No meals logged yet
        }
      } @else if (!unavailable()) {
        · Loading diary…
      }
      @if (entries() || !unavailable()) {
        <div class="line energy" [attr.aria-hidden]="entries() ? null : true">
          @if (!entries()) {
            <strong>—</strong>
          } @else if (total().incomplete.kcal) {
            <span>Partial calories</span>
          } @else if (balance(); as delta) {
            <svg [class.reached]="delta.percent>=100" [class.above]="delta.over" class="dash-energy"  viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="16" stroke="var(--hairline)" stroke-width="5" fill="none"/><circle cx="20" cy="20" r="16" stroke="var(--protein-color,var(--accent))" stroke-width="5" fill="none" stroke-linecap="round" pathLength="100" [attr.stroke-dasharray]="delta.percent+' 100'"/>@if(delta.percent>=100){<path [attr.d]="delta.over ? 'M20 13v14M13 20h14' : 'M12 20l5 5 11-11'" stroke="currentColor" stroke-width="3" stroke-linecap="round" fill="none"/>}</svg>
            <div class="balance" [class.over]="delta.over">
              <strong>{{ delta.amount | number: '1.0-0' }}</strong>
              kcal {{ delta.over ? 'over' : 'left' }}
            </div>
          }
          @if (entries()) {
            <span class="consumed">
              {{ total().values.kcal | number: '1.0-1' }}{{ total().incomplete.kcal ? '+' : '' }} kcal logged
            </span>
          }
        </div>
        <ft-macro-summary [class.m-only]="entries()?.length === 0" [total]="entries() ? total() : null" />
      }
      @if (pending()) {
        · Waiting to sync
      }
      @if (unavailable()) {
        <div class="line">
          {{ entries() ? 'Saved on this device · Totals may be incomplete' : 'Diary unavailable' }}
          <button type="button" (click)="retry()">Retry</button>
        </div>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
      font-size: 0.88rem;
      font-variant-numeric: tabular-nums;
      overflow-wrap: anywhere;
    }
    .line {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 4px 12px;
    }
    h2 {
      margin: 0;
      color: inherit;
      font-size: 19px;
      font-weight: 690;
      letter-spacing: -0.028em;
    }
    a,
    button {
      display: inline-flex;
      align-items: center;
      min-height: 44px;
      color: var(--accent-deep);
      background: none;
      border: 0;
      font: inherit;
      font-weight: 650;
      cursor: pointer;
    }
    [role='status'] {
      color: var(--ink-secondary);
    }
    .energy {
      margin: 8px 0 14px;
      align-items: baseline;
    }
    .balance {
      color: var(--dash-text);
      font-size: 1rem;
      font-weight: 600;
    }
    .balance.over { color: light-dark(#a33a19, #ffae83); }
    .consumed { font-weight: 500; }
    .energy strong {
      color: inherit;
      font-size: clamp(2rem, 8vw, 2.4rem);
      line-height: 1.2;
      letter-spacing: -0.04em;
    }
    ft-macro-summary {
      color: var(--dash-text);
    }
  `,
})
export class DiarySummaryComponent {
  private readonly auth = inject(Auth);
  private readonly api = inject(ApiService);
  private readonly profile = inject(ProfileService);
  private readonly attempt = signal(0);
  readonly date = input.required<string>();
  readonly entries = signal<FoodEntry[] | null>(null);
  readonly unavailable = signal(false);
  readonly pending = signal(false);
  readonly total = computed(() => summarize(this.entries() ?? []));
  readonly balance = computed(() => {
    const profile = this.profile.profile();
    if (!profile) return null;
    const delta = profileCalorieTarget(profile) - this.total().values.kcal;
    return {percent:Math.min(100,this.total().values.kcal*100/Math.max(1,profileCalorieTarget(profile))), amount: Math.abs(delta), over: delta < 0 };
  });

  retry() {
    this.attempt.update((n) => n + 1);
  }

  constructor() {
    effect((onCleanup) => {
      this.attempt();
      const day = this.date();
      const owner = this.auth.currentUser?.uid;
      this.entries.set(null);
      this.unavailable.set(false);
      this.pending.set(false);
      if (!owner) {
        this.unavailable.set(true);
        return;
      }
      const cache = new DiaryCache(owner);
      const show = (rows: NutritionRecord[] | undefined) => {
        if (this.auth.currentUser?.uid !== owner) return;
        const queued = cache.pending().filter((row) => row.date === day);
        this.pending.set(queued.length > 0);
        if (rows || queued.length) {
          this.entries.set(
            mergeDiary(rows ?? [], queued).filter(
              (row): row is FoodEntry => row.kind === 'entry' && row.date === day,
            ),
          );
        }
      };
      const request = this.api
        .getOnce<{ records: NutritionRecord[] }>('/nutrition', {
          params: { from: day, to: day, scope: 'entries' },
          timeout: 8000,
        })
        .pipe(
          retry({
            count: 1,
            delay: (error) => {
              if (
                error.status !== 0 ||
                navigator.onLine === false ||
                this.auth.currentUser?.uid !== owner
              )
                throw error;
              return timer(500 + Math.floor(Math.random() * 1500));
            },
          }),
        )
        .subscribe({
          next: (result) => show(result.records),
          error: (err) => {
            if (this.auth.currentUser?.uid !== owner) return;
            this.unavailable.set(true);
            if (err.status === 0 || err.status >= 500) show(cache.read(day)?.records);
          },
        });
      onCleanup(() => request.unsubscribe());
    });
  }
}
