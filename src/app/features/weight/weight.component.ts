import {SwipeAction,TrendMotion} from '../../shared/motion';
import { HandoffDirective } from '../../shared/handoff.directive';
import { ConfirmationService } from '../../shared/components/confirmation';
import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { NzLayoutModule } from 'ng-zorro-antd/layout';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzModalModule } from 'ng-zorro-antd/modal';
import { WeightService } from '../../core/services/weight.service';
import { ProfileService } from '../../core/services/profile.service';
import { AuthService } from '../../core/services/auth.service';
import { UserProfile } from '../../core/models/user-profile.model';
import { WeightEntry } from '../../core/models/weight-entry.model';
import { localDateKey, POUNDS_PER_KG, weightChart } from '../../core/utils/weight-progress';
import { AppMenuComponent } from '../../shared/components/app-menu/app-menu.component';

@Component({
  selector: 'app-weight', standalone: true,
  imports: [SwipeAction,TrendMotion,HandoffDirective, CommonModule, FormsModule, NzLayoutModule, NzIconModule, NzModalModule, AppMenuComponent],
  templateUrl: './weight.component.html', styleUrl: './weight.component.scss',
})
export class WeightComponent implements OnInit {
  private readonly weights = inject(WeightService);
  private readonly destroy = inject(DestroyRef);
  private readonly profile = inject(ProfileService);
  private readonly auth = inject(AuthService);
  private readonly modal = inject(ConfirmationService);
  readonly entries = signal<WeightEntry[]>([]);
  readonly loading = signal(true);
  readonly loaded = signal(false);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly notice = signal('');
  readonly period = signal(30);
  readonly ranges = [{label:'1M',days:30},{label:'3M',days:90},{label:'6M',days:180},{label:'1Y',days:365},{label:'All',days:0}];
  readonly imperial = computed(() => this.profile.units() === 'imperial');
  readonly unit = computed(() => this.imperial() ? 'lb' : 'kg');
  readonly chart = computed(() => weightChart(this.entries(), this.period(), new Date(), this.imperial()));
  readonly latest = computed(() => this.entries().at(-1));
  readonly recent = computed(() => [...this.entries()].reverse());
  readonly selectedDate = signal('');
  readonly selected = computed(() => this.chart().points.find(p => p.date === this.selectedDate()) ?? this.chart().points.at(-1));
  readonly today = localDateKey();
  date = this.today;
  weight: number | null = null;
  readonly editing = computed(() => this.entries().some(e => e.date === this.formDate()));
  readonly formDate = signal(this.today);

  ngOnInit() { this.load(); }
  load() {
    this.loading.set(true); this.error.set('');
    this.weights.getEntries().pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: entries => {
        const initial = !this.loaded();
        this.entries.set(entries); this.loaded.set(true); this.loading.set(false);
        // A background refresh must not replace a weight the user is typing.
        if (initial) this.selectFormDate();
      },
      error: () => { this.loading.set(false); this.error.set('Could not load your weight history. Please try again.'); },
    });
  }
  displayWeight(kg: number) { return kg * (this.imperial() ? POUNDS_PER_KG : 1); }
  selectFormDate() {
    this.formDate.set(this.date);
    const entry = this.entries().find(e => e.date === this.date);
    const kg = entry?.weightKg ?? this.latest()?.weightKg ?? this.profile.weightKg();
    this.weight = kg == null ? null : Math.round(this.displayWeight(kg) * 10) / 10;
    this.notice.set('');
  }
  valid() {
    const kg = Number(this.weight) / (this.imperial() ? POUNDS_PER_KG : 1);
    const date = new Date(`${this.date}T12:00:00Z`);
    return this.loaded() && this.weight != null && Number.isFinite(kg) && kg >= 1 && kg <= 500
      && Number.isFinite(date.getTime()) && date.toISOString().slice(0,10) === this.date
      && this.date >= '1900-01-01' && this.date <= this.today;
  }
  save() {
    if (!this.valid() || this.busy()) return;
    this.busy.set(true); this.error.set(''); this.notice.set('');
    const date = this.date;
    const weightKg = Math.round(Number(this.weight) / (this.imperial() ? POUNDS_PER_KG : 1) * 10000) / 10000;
    this.weights.save(date, weightKg).subscribe({
      next: response => { this.accept(response); this.selectedDate.set(date); this.notice.set('Weight saved.'); },
      error: () => { this.busy.set(false); this.error.set('Your entry was not saved. Check your connection and try again.'); },
    });
  }
  edit(entry: WeightEntry) {
    this.date = entry.date; this.selectFormDate();
    document.getElementById('weight-input')?.focus();
  }
  remove(entry: WeightEntry) {
    if (this.busy()) return;
    this.modal.confirm({nzTitle:'Delete this weigh-in?',nzContent:`Remove the entry for ${entry.date}?`,nzOkText:'Delete',nzCancelText:'Keep entry',nzOkDanger:true,
      nzOnOk: () => { this.busy.set(true); this.error.set(''); this.weights.remove(entry.date).subscribe({
        next: response => { this.accept(response); this.selectFormDate(); this.notice.set('Entry deleted.'); },
        error: () => { this.busy.set(false); this.error.set('Could not delete this entry. Please try again.'); },
      }); },
    });
  }
  private accept(response: {entries:WeightEntry[];profile:UserProfile}) {
    this.entries.set(response.entries); this.busy.set(false);
    if (response.profile) this.profile.acceptServerProfile(response.profile);
  }
  logout() { this.auth.logout().subscribe(); }
}
