import { finalize } from 'rxjs';
import { activityFactor, calorieTarget } from '../../core/utils/nutrition-target';
import { FitSlider } from '../../shared/glisse/controls';
import { Component, computed, effect, inject, signal, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { NzLayoutModule } from 'ng-zorro-antd/layout';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzCardModule } from 'ng-zorro-antd/card';
import { NzInputNumberModule } from 'ng-zorro-antd/input-number';
import { NzMessageService } from 'ng-zorro-antd/message';
import { AuthService } from '../../core/services/auth.service';
import { ProfileService } from '../../core/services/profile.service';
import { AppMenuComponent } from '../../shared/components/app-menu/app-menu.component';
import {
  cmToFeetInches,
  displayWeight,
  feetInchesToCm,
  kgToLb,
  toCanonicalWeight,
  weightUnitLabel,
} from '../../core/utils/units';

@Component({
  selector: 'app-bmi',
  standalone: true,
  imports: [
    FitSlider,
    CommonModule,
    FormsModule,
    NzLayoutModule,
    NzButtonModule,
    NzIconModule,
    NzCardModule,
    NzInputNumberModule,
    AppMenuComponent,
  ],
  templateUrl: './bmi.component.html',
  styleUrls: ['./bmi.component.scss']
})
export class BmiComponent implements OnDestroy {
  private readonly profileService = inject(ProfileService);
  private readonly authService = inject(AuthService);
  private readonly message = inject(NzMessageService);
  private profileRevision = 0;
  private goalRevision = 0;

  // canonical metric — seeded from profile, synced back to profile (single source of truth)
  height = signal<number>(170); // cm
  weight = signal<number>(70);  // kg
  age = signal<number>(30);
  sex = signal<'male' | 'female'>('male');

  // calculator state only, not persisted in profile
  strengthTrainingDays = signal<number>(4);
  goal = signal<'lose' | 'maintain' | 'gain'>('lose');
  goalRate = signal<number>(0.5);

  readonly units = this.profileService.units;
  readonly goalRateDisplay = computed(() => this.units() === 'imperial' ? kgToLb(this.goalRate()) : this.goalRate());
  readonly isImperial = computed(() => this.units() === 'imperial');
  readonly weightUnit = computed(() => weightUnitLabel(this.units()));
  readonly weightInput = computed(() => displayWeight(this.weight(), this.units()));
  readonly feet = computed(() => cmToFeetInches(this.height()).feet);
  readonly inches = computed(() => cmToFeetInches(this.height()).inches);

  private hydrated = false;
  private patchTimer: ReturnType<typeof setTimeout> | null = null;
  private goalTimer: ReturnType<typeof setTimeout> | null = null;

  readonly profilePending = signal(true);

  constructor() {
    this.profileService.load().pipe(finalize(() => this.profilePending.set(false))).subscribe({
      error: () => this.message.error('Could not load your profile. Check your connection.'),
    });
    // seed from profile once, when it becomes available — includem si obiectivul,
    // ritmul si numarul de antrenamente alese la onboarding
    effect(() => {
      const p = this.profileService.profile();
      if (!p || this.hydrated) return;
      if (p.heightCm) this.height.set(p.heightCm);
      if (p.weightKg) this.weight.set(p.weightKg);
      if (p.age) this.age.set(p.age);
      if (p.sex === 'male' || p.sex === 'female') this.sex.set(p.sex);
      if (p.goal) this.goal.set(p.goal);
      if (p.goalRate != null) this.goalRate.set(p.goalRate);
      this.strengthTrainingDays.set(p.strengthTrainingDays ?? Math.min(7, p.weeklyWorkoutGoal ?? 4));
      this.hydrated = true;
    });
  }

  ngOnDestroy() {
    if (this.patchTimer) { clearTimeout(this.patchTimer); this.patchTimer = null; this.syncProfile(); }
    if (this.goalTimer) { clearTimeout(this.goalTimer); this.goalTimer = null; this.syncGoal(); }
  }

  // use computed for auto calculated values
  bmi = computed(() => {
    const h = this.height() / 100;
    const w = this.weight();
    if (h === 0) return '0.0';
    return (w / (h * h)).toFixed(1);
  });

  bmiCategory = computed(() => {
    const value = parseFloat(this.bmi());
    if (value < 18.5) return { text: 'Underweight', color: 'gold' };
    if (value < 25) return { text: 'Healthy weight', color: 'green' };
    if (value < 30) return { text: 'Overweight', color: 'gold' };
    return { text: 'Obesity', color: 'red' };
  });

  activityFactor = computed(() => activityFactor(this.strengthTrainingDays()));

  basalCalories = computed(() => {
    const base =
      10 * this.weight() +
      6.25 * this.height() -
      5 * this.age();
    return Math.round(base + (this.sex() === 'male' ? 5 : -161));
  });

  maintenanceCalories = computed(() =>
    Math.round(this.basalCalories() * this.activityFactor()),
  );

  calorieAdjustment = computed(() =>
    Math.round((this.goalRate() * 7700) / 7),
  );

  readonly calorieOverride = computed(() => this.profileService.profile()?.nutritionCalorieOverride ?? null);
  targetCalories = computed(() => this.calorieOverride() ??
    calorieTarget(this.basalCalories(), this.maintenanceCalories(), this.goal(), this.calorieAdjustment()));

  resetCalorieOverride() {
    this.profileService.patch({ nutritionCalorieOverride: null }).subscribe({
      error: () => this.message.error('Your calorie target could not be reset.'),
    });
  }

  setGoal(goal: 'lose' | 'maintain' | 'gain') {
    this.goal.set(goal);
    if (goal === 'gain' && this.goalRate() > 0.5) {
      this.goalRate.set(0.5);
    }
    this.queueGoalSync();
  }

  onGoalRate(value: number) {
    if (this.goalRate() === value) return;
    this.goalRate.set(value);
    this.queueGoalSync();
  }

  onStrengthDays(value: number) {
    if (!Number.isInteger(value) || value < 0 || value > 7) return;
    this.strengthTrainingDays.set(value);
    this.queueGoalSync();
  }

  // obiectivul, ritmul si antrenamentele/saptamana sunt persistate in profil,
  // ca sa ramana sincronizate cu onboarding-ul si dashboard-ul
  private queueGoalSync() {
    this.goalRevision++;
    if (!this.profileService.profile()) return;
    if (this.goalTimer) clearTimeout(this.goalTimer);
    this.goalTimer = setTimeout(() => { this.goalTimer = null; this.syncGoal(); }, 600);
  }

  private syncGoal() {
    const revision = this.goalRevision;
    this.profileService.patch({
      goal: this.goal(),
      goalRate: this.goalRate(),
      strengthTrainingDays: Math.round(this.strengthTrainingDays()),
    }).subscribe({ error: () => {
      if (revision !== this.goalRevision) return;
      const saved = this.profileService.profile();
      if (saved) { this.goal.set(saved.goal ?? 'maintain'); this.goalRate.set(saved.goalRate ?? 0.5); this.strengthTrainingDays.set(saved.strengthTrainingDays ?? Math.min(7, saved.weeklyWorkoutGoal ?? 4)); }
      this.message.error('Your nutrition preferences could not be saved. Check your connection and try again.');
    } });
  }

  // physical data changes propagate to the rest of the app via profile
  onHeightCm(value: number) {
    this.height.set(value);
    this.queueProfileSync();
  }

  onWeightInput(value: number) {
    this.weight.set(toCanonicalWeight(value, this.units()));
    this.queueProfileSync();
  }

  onFeetInput(value: number) {
    this.height.set(feetInchesToCm(value, this.inches()));
    this.queueProfileSync();
  }

  onInchesInput(value: number) {
    this.height.set(feetInchesToCm(this.feet(), value));
    this.queueProfileSync();
  }

  onAge(value: number) {
    this.age.set(value);
    this.queueProfileSync();
  }

  onSex(value: 'male' | 'female') {
    this.sex.set(value);
    this.queueProfileSync();
  }

  private queueProfileSync() {
    this.profileRevision++;
    if (!this.profileService.profile()) return;
    if (this.patchTimer) clearTimeout(this.patchTimer);
    this.patchTimer = setTimeout(() => { this.patchTimer = null; this.syncProfile(); }, 600);
  }

  private syncProfile() {
    const revision = this.profileRevision;
    this.profileService.patch({
      heightCm: Math.round(this.height()),
      weightKg: Math.round(this.weight() * 10) / 10,
      age: this.age(),
      sex: this.sex(),
    }).subscribe({ error: () => {
      if (revision !== this.profileRevision) return;
      const saved = this.profileService.profile();
      if (saved) { this.height.set(saved.heightCm ?? 170); this.weight.set(saved.weightKg ?? 70); this.age.set(saved.age ?? 30); if (saved.sex) this.sex.set(saved.sex); }
      this.message.error('Your measurements could not be saved. Check your connection and try again.');
    } });
  }

  logout() {
    this.authService.logout().subscribe();
  }
}
