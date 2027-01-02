import { vibrate } from '../../core/utils/haptics';
import {SwipeAction,fly} from '../../shared/motion';
import { HandoffDirective } from '../../shared/handoff.directive';
import { PlateReviewComponent, PlateRow } from './plate-review.component';
import { MacroSummaryComponent } from './macro-summary.component';
import { Auth } from '@angular/fire/auth';
import { HttpErrorResponse } from '@angular/common/http';
import { DiaryCache, mergeDiary } from './diary-cache';
import { WeekCalendarComponent } from '../../shared/components/week-calendar/week-calendar.component';
import { DatePipe, DecimalPipe, NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  NgZone,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { firstValueFrom, fromEvent, merge, takeUntil, timeout } from 'rxjs';
import {
  Food,
  FoodEntry,
  ImportedRecipe,
  Meal,
  NutritionRecord,
  Portion,
  Recipe,
  SavedFood,
  SavedMeal,
  meals,
} from '../../core/models/nutrition.model';
import { ApiService } from '../../core/services/api.service';
import { ProfileService } from '../../core/services/profile.service';
import { WeightService } from '../../core/services/weight.service';
import { profileCalorieTarget } from '../../core/utils/nutrition-target';
import { localDateKey } from '../../core/utils/weight-progress';
import { AppMenuComponent } from '../../shared/components/app-menu/app-menu.component';
import {
  barcodePattern, barcodeKey, normalizeSearch, macroShare,
  emptyNutrients,
  moveDate,
  portionNutrients,
  recipeFood,
  suggestTarget,
  summarize,
  weeklyNutrition,
} from './nutrition-math';
import { Capacitor } from '@capacitor/core';
import { type CameraOption, openAndroidCameraSettings, scanAndroidFood, scanFood } from './food-scanner';

import { commonFoods, commonPortion, searchCommonFoods } from './common-foods';

const manualFood = (name = '', barcode?: string): Food => ({
  name,
  barcode,
  origin: 'manual',
  basis: barcode ? 'g' : 'serving',
  values: emptyNutrients(),
});
const fromApi = '/nutrition';
const diaryTimeout = 5000;
function networkFailure(error: unknown) {
  return (error instanceof HttpErrorResponse && (error.status === 0 || error.status >= 500)) ||
    (error instanceof Error && error.name === 'TimeoutError');
}

@Component({
  selector: 'app-nutrition',
  imports: [SwipeAction,
    HandoffDirective,
    AppMenuComponent,
    PlateReviewComponent,
    MacroSummaryComponent,
    WeekCalendarComponent,
    DatePipe,
    DecimalPipe,
    NgTemplateOutlet,
    FormsModule,
    RouterLink,
  ],
  templateUrl: './nutrition.component.html',
  styleUrl: './nutrition.component.scss',
})
export class NutritionComponent {
  private readonly zone = inject(NgZone);
  private readonly api = inject(ApiService);
  private readonly profile = inject(ProfileService);
  private readonly auth = inject(Auth);
  private readonly owner = this.auth.currentUser?.uid ?? '';
  private readonly cache = new DiaryCache(this.owner);
  private windowRange: { from: string; to: string } | null = null;
  readonly offline = signal(false);
  readonly pending = signal(this.cache.pending());
  private currentOwner() { return this.alive && !!this.owner && this.auth.currentUser?.uid === this.owner; }

  private remember() {
    if (this.windowRange && this.currentOwner()) {
      this.cache.save({...this.windowRange, records: this.records()});
    }
  }

  private async flushPending() {
    const queue = this.cache.pending();
    for (let offset = 0; offset < queue.length; offset += 100) {
      if (!this.currentOwner()) return;
      const batch = queue.slice(offset, offset + 100);
      const response = await firstValueFrom(this.api.put<{records: NutritionRecord[]}>(fromApi, batch).pipe(timeout(diaryTimeout)));
      if (!this.currentOwner()) return;
      const accepted = new Set(response.records.map(row => row.id));
      for (const row of batch) if (accepted.has(row.id)) this.cache.acknowledge(row);
      this.pending.set(this.cache.pending());
    }
  }
  private readonly weight = inject(WeightService);
  private readonly destroy = inject(DestroyRef);
  private readonly dailySummary = viewChild<ElementRef<HTMLElement>>('dailySummary');
  private readonly diaryTop = viewChild<ElementRef<HTMLElement>>('diaryTop');
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('editor');
  readonly quantity = viewChild.required<ElementRef<HTMLDialogElement>>('quantity');
  readonly foodFilter = signal<'Common' | 'Recent' | 'Favorites' | 'Recipes' | 'Saved meals'>('Recent');
  readonly foodFilters = ['Common', 'Recent', 'Favorites', 'Recipes', 'Saved meals'] as const;
  private readonly video = viewChild.required<ElementRef<HTMLVideoElement>>('video');
  private readonly scannerFrame = viewChild.required<ElementRef<HTMLElement>>('scannerFrame');
  private scanner?: AbortController;
  private loadVersion = 0;
  private catalogVersion = 0;
  private catalogRequest?: AbortController;
  private transfer?: { key: string; records: NutritionRecord[] };
  private alive = true;

  readonly today = localDateKey();
  readonly date = signal(this.today);
  readonly records = signal<NutritionRecord[]>([]);
  readonly loaded = signal(false);
  readonly error = signal('');
  readonly busy = signal(false);
  readonly meals = meals;
  readonly portionUnits = [
    { id: 'g', label: 'Grams' },
    { id: 'ml', label: 'ml' },
    { id: 'serving', label: 'Servings' },
  ] as const;
  readonly moveDateForTemplate = moveDate;
  readonly macros = [
    { key: 'protein', label: 'Protein' },
    { key: 'carbs', label: 'Carbs' },
    { key: 'fat', label: 'Fat' },
  ] as const;
  readonly facts = [{ key: 'kcal', label: 'Calories (kcal)' }, ...this.macros] as const;
  readonly totals = computed(() => summarize(this.entriesFor(this.date())));
  readonly target = computed(() => {
    const profile = this.profile.profile();
    return profile ? profileCalorieTarget(profile) : null;
  });
  readonly reportOpen = signal(false);
  readonly foodDates = computed(
    () => new Set(this.records().flatMap((row) => (row.kind === 'entry' ? [row.date] : []))),
  );
  readonly displayedKcal = computed(() => this.animatedCalories() ?? this.totals().values.kcal);
  readonly calorieProgress = computed(() => {
    const target = this.target();
    return this.loaded() && target ? Math.min(100, (this.displayedKcal() / target) * 100) : 0;
  });
  readonly remaining = computed(() => (this.target() ?? 0) - this.displayedKcal());
  readonly dayCalories = computed(() => {
    const totals = new Map<string, number>();
    for (const row of this.records()) {
      if (row.kind === 'entry') totals.set(row.date, (totals.get(row.date) ?? 0) + (this.portionEnergy(row) ?? 0));
    }
    return totals;
  });
  readonly hasReviewHistory = computed(() => this.records().filter(row => row.kind === 'complete').length >= 21);
  readonly week = computed(() => weeklyNutrition(this.records(), this.date()));
  readonly weeklyPeak = computed(() => Math.max(1, this.target() ?? 0,
    ...this.week().map(day => day.incomplete.kcal ? 0 : day.values.kcal)));
  readonly loggedDays = computed(() => this.week().filter((day) => day.count > 0).length);
  readonly average = computed(() =>
    Object.fromEntries(
      this.facts.map(({ key }) => {
        const days = this.week().filter((day) => day.count && !day.incomplete[key]);
        return [
          key,
          {
            count: days.length,
            value: days.length
              ? days.reduce((sum, day) => sum + day.values[key], 0) / days.length
              : 0,
          },
        ];
      }),
    ),
  );
  readonly suggestion = signal<number | null>(null);

  readonly photoEnabled = signal(false);
  readonly pane = signal<'photo' | 'find' | 'portion' | 'library' | 'recipe' | 'copy' | 'save-meal'>('find');
  readonly activeMeal = signal<Meal>('breakfast');
  readonly cameraDenied = signal(false);
  readonly scanning = signal(false);
  readonly detectedCode = signal('');
  readonly results = signal<Food[]>([]);
  readonly editorError = signal('');
  readonly catalogMessage = signal('');
  readonly searching = signal(false);
  readonly importsBusy = signal(false);
  readonly library = computed(() =>
    this.records().filter(
      (row) => row.kind === 'food' || row.kind === 'recipe' || row.kind === 'meal',
    ),
  );
  readonly filteredLibrary = computed(() => this.library().filter(row => row.kind ===
    ({ Common: 'entry', Recent: 'entry', Favorites: 'food', Recipes: 'recipe', 'Saved meals': 'meal' } as const)[this.foodFilter()]));
  selectFoodFilter(tab: (typeof this.foodFilters)[number]) {
    this.invalidateCatalog();
    this.foodFilter.set(tab);
    this.results.set([]);
    this.query = '';
    this.catalogMessage.set('');
    this.editorError.set('');
  }
  readonly recent = computed(() => {
    const entries = this.records().filter((row) => row.kind === 'entry');
    const foods = new Map<string, FoodEntry>();
    for (const entry of [...entries].reverse().sort((a, b) => b.date.localeCompare(a.date))) {
      if (entry.food.values.kcal === null) continue;
      const key = barcodeKey(entry.food.barcode) || entry.food.name.toLocaleLowerCase();
      if (!foods.has(key)) foods.set(key, entry);
    }
    return Array.from(foods.values()).slice(0, 8);
  });

  readonly commonFoods = commonFoods;
  readonly serving = computed(() => commonPortion(this.food()));
  countPortions = false;
  get quantityValue() {
    const size = this.countPortions && this.serving()?.size;
    return size && this.amount !== null ? Number((this.amount / size).toFixed(4)) : this.amount;
  }
  set quantityValue(value: number | null) {
    const size = this.countPortions ? this.serving()?.size ?? 1 : 1;
    this.amount = value === null ? null : Number((value * size).toFixed(4));
  }

  food = signal<Food>(manualFood());
  amount: number | null = 1;
  editId: string | null = null;
  ingredientIndex: number | null = null;
  private entryId = '';
  private favoriteId = '';
  name = '';
  query = '';
  readonly searchOpen = signal(false);
  private readonly catalogField = viewChild<ElementRef<HTMLInputElement>>('catalogField');
  private readonly changeDetector = inject(ChangeDetectorRef, {optional:true});

  toggleSearch(trigger: HTMLButtonElement) {
    if (this.searchOpen()) {
      this.searchOpen.set(false);
      this.updateQuery('');
      trigger.focus({preventScroll:true});
      return;
    }
    this.searchOpen.set(true);
    this.changeDetector?.detectChanges();
    this.catalogField()?.nativeElement.focus({preventScroll:true});
  }
  closeSearchWithEscape(event: Event, trigger: HTMLButtonElement) {
    if (!this.searchOpen()) return;
    event.preventDefault();
    event.stopPropagation();
    this.toggleSearch(trigger);
  }
  copiedDate = moveDate(this.today, -1);
  copiedMeal: Meal | 'day' = 'breakfast';
  recipe = signal<Recipe>(this.emptyRecipe());
  recipeUrl = '';
  recipeNotes: string[] = [];

  constructor() {
    this.profile
      .load()
      .pipe(takeUntilDestroyed())
      .subscribe({ error: () => {} });
    this.destroy.onDestroy(() => {
      this.alive = false;
      cancelAnimationFrame(this.calorieFrame);
      this.stopCamera();
      this.invalidateCatalog();
    });
    merge(fromEvent(window, 'online'), fromEvent(window, 'focus')).pipe(takeUntilDestroyed()).subscribe(() => {
      if (navigator.onLine === false || document.querySelector('dialog.nutrition-editor[open]')) return;
      if (this.currentOwner() && (this.offline() || this.pending().length)) void this.load(this.date());
    });
    const requested = inject(ActivatedRoute, { optional: true })?.snapshot.queryParamMap.get('date');
    const valid = requested && /^\d{4}-\d{2}-\d{2}$/.test(requested) &&
      requested >= '1900-01-01' && requested <= this.today &&
      localDateKey(new Date(requested + 'T12:00:00')) === requested;
    void this.load(valid ? requested : this.today);
  }

  amountText(portion: Portion) {
    const unit = portion.food.basis;
    return `${portion.amount} ${unit === 'serving' && portion.amount !== 1 ? 'servings' : unit}`;
  }
  portionEnergy(portion: Portion) {
    return portionNutrients(portion).kcal;
  }
  entriesFor(date: string, meal?: Meal): FoodEntry[] {
    return this.records().filter(
      (row): row is FoodEntry =>
        row.kind === 'entry' && row.date === date && (!meal || row.meal === meal),
    );
  }
  readonly expandedMeal = signal<string | null>(null);

  async load(date: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < '1900-01-01' || date > this.today) return;
    if (this.busy()) return;
    if (!this.currentOwner()) return;
    const version = ++this.loadVersion;
    // Keep acknowledged portions visible if the subsequent diary read fails.
    const queuedAtStart = this.cache.pending();
    this.offline.set(false);
    if (date !== this.date()) this.expandedMeal.set(null);
    this.date.set(date);
    this.error.set('');
    this.loaded.set(false);
    this.photoEnabled.set(false);
    this.suggestion.set(null);
    const weekday = new Date(date + 'T12:00:00Z').getUTCDay();
    const weekEnd = moveDate(date, (7 - weekday) % 7);
    const to = weekEnd < this.today ? weekEnd : this.today;
    const from = moveDate(
      date,
      -Math.min(28, Math.round((Date.parse(date) - Date.parse('1900-01-01')) / 86_400_000)),
    );
    try {
      if (navigator.onLine === false) throw new HttpErrorResponse({status: 0});
      if (this.pending().length) {
        this.busy.set(true);
        try { await this.flushPending(); } finally { this.busy.set(false); }
        if (!this.currentOwner() || version !== this.loadVersion) return;
      }
      const { records, photoEnabled } = await firstValueFrom(
        this.api
          .get<{
            photoEnabled?: boolean;
            records: NutritionRecord[];
          }>(fromApi, { params: { from, to }, timeout: diaryTimeout })
          .pipe(timeout(diaryTimeout), takeUntilDestroyed(this.destroy)),
      );
      if (!this.currentOwner() || version !== this.loadVersion) return;
      this.photoEnabled.set(photoEnabled === true);
      this.windowRange = {from, to};
      this.records.set(records);
      this.remember();
      this.loaded.set(true);
    } catch (error) {
      if (!this.currentOwner() || version !== this.loadVersion) return;
      if (networkFailure(error)) {
        const data = this.cache.read(date);
        this.offline.set(true);
        this.windowRange = data ? {from: data.from, to: data.to} : null;
        const pending = this.cache.pending();
        this.pending.set(pending);
        const local = [...queuedAtStart, ...pending].filter(row => row.date >= from && row.date <= to);
        this.records.set(mergeDiary(data?.records ?? [], local));
        this.loaded.set(true);
      } else {
        this.records.set([]);
        this.error.set('Your diary could not load. Try again.');
      }
    }
  }
  readonly macroShare = macroShare;
  readonly summarize = summarize;
  readonly portionNutrients = portionNutrients;

  suggestedMeal(): Meal {
    const hour = new Date().getHours();
    if (hour < 5 || hour >= 22 || (hour >= 15 && hour < 18)) return 'snack';
    return hour < 11 ? 'breakfast' : hour < 15 ? 'lunch' : 'dinner';
  }

  openAdd(meal: Meal, camera = false) {
    this.open(meal, 'find', camera);
  }
  openEdit(entry: FoodEntry) {
    if (this.pending().some(row => row.id === entry.id)) {
      this.error.set('Sync this entry before editing it.');
      return;
    }
    this.open(entry.meal, 'portion');
    this.chooseFood(entry.food, entry.amount, true);
    this.editId = entry.id;
  }
  openLibrary() {
    this.open('breakfast', 'library');
  }
  openCopy(meal: Meal) {
    this.open(meal, 'copy');
    this.copiedDate = moveDate(this.date(), -1);
    this.copiedMeal = meal;
  }
  openSaveMeal(meal: Meal) {
    this.open(meal, 'save-meal');
    this.name = meals.find((item) => item.id === meal)!.name;
  }

  private open(meal: Meal, pane: ReturnType<typeof this.pane>, camera = false) {
    if (!this.loaded() || this.busy() || this.leaving) return;
    this.activeMeal.set(meal);
    this.foodFilter.set(this.recent().length ? 'Recent' : 'Common');
    this.pane.set(pane);
    this.editorError.set('');
    this.catalogMessage.set('');
    this.query = '';
    this.results.set([]);
    this.detectedCode.set('');
    this.searchOpen.set(false);
    this.editId = null;
    this.ingredientIndex = null;
    this.transfer = undefined;
    // Render the final layout before showModal measures and focuses the dialog.
    this.scanning.set(camera);
    this.changeDetector?.detectChanges();
    this.dialog().nativeElement.showModal();
    if (!camera) this.slideEditor(false);
    if (camera) void this.startCamera();
  }

  private leaving = false;
  private motion?: Animation;

  private slideEditor(exit: boolean) {
    const sheet = this.dialog().nativeElement;
    if (!sheet.open || !sheet.animate || !sheet.matches('.food-browser, .meal-photo') ||
        !matchMedia('(max-width: 900px) and (prefers-reduced-motion: no-preference)').matches) return;
    const start = getComputedStyle(sheet).translate;
    if (this.motion?.playState === 'running') this.motion.cancel();
    this.motion = sheet.animate(
      { translate: exit ? [start, '0 100%'] : ['0 100%', '0 0'] },
      { duration: exit ? 220 : 300, easing: exit ? 'cubic-bezier(.4,0,1,1)' : 'cubic-bezier(.2,0,0,1)' }
    );
    return this.motion;
  }

  close() {
    if (this.busy() || this.leaving) return;
    this.stopCamera();
    this.invalidateCatalog();
    this.quantity().nativeElement.close();
    const sheet = this.dialog().nativeElement;
    const slide = this.slideEditor(true);
    if (!slide) return sheet.close();
    this.leaving = true;
    const finish = () => {
      if (this.motion !== slide) return;
      this.motion = undefined;
      this.leaving = false;
      sheet.close();
    };
    void slide.finished.then(finish, finish);
  }
  editorClosed() {
    if (this.dialog().nativeElement.open) return;
    this.motion?.cancel();
    this.motion = undefined;
    this.leaving = false;
    if (this.pane() === 'photo') this.pane.set('find');
    this.stopCamera();
    this.invalidateCatalog();
  }

  setMeal(meal: Meal) {
    this.activeMeal.set(meal);
  }

  addMealPhoto() {
    if (this.photoEnabled()) this.open(this.suggestedMeal(), 'photo');
  }

  openPhoto() {
    this.invalidateCatalog();
    this.editorError.set('');
    this.pane.set('photo');
    this.changeDetector?.detectChanges();
    this.dialog().nativeElement.scrollTop = 0;
    this.slideEditor(false);
  }

  async savePlate(rows: PlateRow[]) {
    if (!rows.length || !this.photoEnabled() || this.busy()) return;
    const entries: FoodEntry[] = rows.map(row => ({
      ...row, kind: 'entry', meal: this.activeMeal(), date: this.date(),
    }));
    await this.logEntries(entries);
  }

  quickAdd() {
    this.chooseFood(manualFood('Quick add'), 1, true);
  }

  manual(value = '') {
    const code = normalizeSearch(value);
    const barcode = barcodePattern.test(code);
    const food = barcode ? manualFood('', code) : manualFood(code);
    if (code && !barcode) food.basis = 'g';
    this.chooseFood(food, undefined, true);
  }

  chooseFood(food: Food, amount = commonPortion(food)?.size ?? (food.basis === 'serving' ? 1 : 100), editDetails = false) {
    this.invalidateCatalog();
    this.stopCamera();
    if (this.ingredientIndex !== null) {
      const previous = this.recipe().ingredients[this.ingredientIndex];
      this.patchIngredient(this.ingredientIndex, {
        food,
        amount: previous.food.basis === food.basis ? previous.amount : amount,
      });
      this.returnToRecipe();
      return;
    }
    const missing = !editDetails && !!food.barcode && !food.values.kcal;
    this.labelOnly.set(missing);
    this.labelReason.set(food.name.trim() ? 'Calories unavailable.' : 'Food not found.');
    if (missing) food = manualFood(food.name.trim() || 'Product ' + food.barcode, food.barcode);
    this.food.set({ ...food, values: { ...food.values } });
    this.amount = missing ? null : amount;
    this.countPortions = !!commonPortion(food);
    this.entryId = crypto.randomUUID();
    this.removedBarcode = '';
    this.favoriteId = crypto.randomUUID();
    this.editorError.set('');
    if (editDetails || food.values.kcal === null) this.pane.set('portion');
    else this.quantity().nativeElement.showModal();
  }

  editFoodDetails() {
    this.quantity().nativeElement.close();
    this.pane.set('portion');
  }

  setFood(patch: Partial<Food>) {
    if (patch.basis && patch.basis !== this.food().basis) {
      if (patch.basis === 'serving') this.amount = 1;
      else if (this.food().basis === 'serving') this.amount = 100;
    }
    this.food.update((food) => ({ ...food, ...patch }));
  }
  setNutrient(key: keyof Food['values'], value: number | null) {
    this.food.update((food) => ({ ...food, values: { ...food.values, [key]: value } }));
  }

  readonly cameraChoices = signal<CameraOption[]>([]);
  readonly selectedCamera = signal('');
  private preferredCamera = '';

  switchCamera(deviceId: string) {
    if (!deviceId || deviceId === this.selectedCamera() || !this.scanning()) return;
    this.preferredCamera = deviceId;
    this.stopCamera();
    void this.startCamera();
  }

  readonly torchTrack = signal<MediaStreamTrack | null>(null);
  readonly torchOn = signal(false);
  readonly torchPending = signal(false);
  readonly labelReason = signal('');
  readonly labelOnly = signal(false);

  async toggleTorch() {
    const track = this.torchTrack();
    if (!track || this.torchPending()) return;
    this.torchPending.set(true);
    const torch = !this.torchOn();
    try {
      await track.applyConstraints({advanced: [{torch} as MediaTrackConstraintSet]});
      if (this.torchTrack() === track) {
        const actual = (track.getSettings?.() as (MediaTrackSettings & { torch?: boolean }) | undefined)?.torch;
        this.torchOn.set(actual ?? torch);
        this.editorError.set(actual !== undefined && actual !== torch ? 'Flash unavailable on this camera.' : '');
      }
    } catch {
      if (this.torchTrack() === track) this.editorError.set('Flash unavailable. Try more light.');
    } finally {
      if (this.torchTrack() === track) this.torchPending.set(false);
    }
  }

  async startCamera() {
    if (this.scanner) return;
    this.invalidateCatalog();
    this.catalogMessage.set('');
    this.editorError.set('');
    const request = new AbortController();
    this.scanner = request;
    this.detectedCode.set('');
    this.scanning.set(true);
    this.changeDetector?.detectChanges();
    const onBarcode = (code: string) => {
      this.zone.run(() => {
        if (request.signal.aborted) return;
        this.detectedCode.set(code);
        void this.search(code);
      });
    };
    try {
      if (Capacitor.getPlatform() === 'android') {
        const code = await scanAndroidFood();
        if (code && barcodePattern.test(code)) onBarcode(code);
      } else {
        await this.zone.runOutsideAngular(() => scanFood(
          this.video().nativeElement,
          this.scannerFrame().nativeElement,
          request.signal,
          onBarcode,
          track => this.zone.run(() => {
            if (!request.signal.aborted) this.torchTrack.set(track);
          }),
          this.preferredCamera,
          (devices, active) => this.zone.run(() => {
            if (request.signal.aborted) return;
            this.cameraChoices.set(devices);
            this.selectedCamera.set(active);
          }),
        ));
      }
    } catch (error) {
      if (!request.signal.aborted) {
        const denied = error instanceof DOMException && error.name === 'NotAllowedError';
        this.cameraDenied.set(denied && Capacitor.getPlatform() === 'android');
        this.editorError.set(denied
          ? 'Camera access was denied. Allow the camera in your app or browser settings, or enter the barcode below.'
          : 'Camera unavailable. Try again or enter the barcode below.');
      }
    } finally {
      if (this.scanner === request) this.stopCamera();
    }
  }
  async openCameraSettings() {
    try {
      await openAndroidCameraSettings();
    } catch {
      this.editorError.set('Open Settings, choose FitTrack, then allow Camera under Permissions.');
    }
  }

  enterBarcode() {
    this.stopCamera();
    this.updateQuery('');
    this.searchOpen.set(true);
    this.changeDetector?.detectChanges();
    this.catalogField()?.nativeElement.focus({preventScroll:true});
  }

  stopCamera() {
    this.cameraChoices.set([]);
    this.selectedCamera.set('');
    this.torchTrack.set(null);
    this.torchPending.set(false);
    this.torchOn.set(false);
    this.scanner?.abort();
    this.scanner = undefined;
    this.scanning.set(false);
  }

  private invalidateCatalog() {
    this.cameraDenied.set(false);
    this.catalogVersion++;
    this.catalogRequest?.abort();
    this.searching.set(false);
  }

  updateQuery(value: string) {
    this.invalidateCatalog();
    this.query = value;
    this.catalogMessage.set('');
    this.editorError.set('');
    this.detectedCode.set('');
    this.results.set([]);
  }

  async search(value = this.query) {
    this.stopCamera();
    this.invalidateCatalog();
    const query = normalizeSearch(value);
    this.searchOpen.set(true);
    this.query = query;
    const code = barcodePattern.test(query);
    this.results.set([]);
    this.editorError.set('');
    if (query.length < 2 || (/^\d+$/.test(query) && !code)) {
      this.catalogMessage.set('Enter a food name or an 8, 12, 13 or 14 digit barcode.');
      return;
    }
    if (code) {
      const key = barcodeKey(query);
      const saved = this.library().find(
        (row): row is SavedFood => row.kind === 'food' && barcodeKey(row.food.barcode) === key,
      );
      const previous = saved ?? this.records().reduce<FoodEntry | undefined>((latest, row) => {
        if (row.kind !== 'entry' || barcodeKey(row.food.barcode) !== key) return latest;
        return !latest || row.date >= latest.date ? row : latest;
      }, undefined);
      if (previous) {
        this.chooseFood(previous.food);
        return;
      }
    }
    const local = code ? [] : this.library().filter(
      (row): row is SavedFood =>
        row.kind === 'food' &&
        row.food.values.kcal !== null &&
        row.name.toLocaleLowerCase().includes(query.toLocaleLowerCase()),
    );
    const localFoods = [...(code ? [] : searchCommonFoods(query)), ...local.map(row => row.food)];
    this.results.set(localFoods);
    this.catalogMessage.set('');
    if (this.offline() && !code) {
      this.catalogMessage.set('Offline · Showing foods available on this device.');
      return;
    }
    this.searching.set(true);
    const version = this.catalogVersion;
    // Use HttpClient through ApiService and cancel stale subscriptions, including retry timers.
    const cancel = new AbortController();
    this.catalogRequest = cancel;
    try {
      if (code && this.offline() && this.ingredientIndex === null) {
        this.chooseFood(manualFood('', query));
        this.labelReason.set('Offline. Could not check this barcode.');
        return;
      }
      const response = await this.getCatalog(code, query, cancel.signal);
      if (version !== this.catalogVersion) return;
      if (code && response.foods.length === 1) {
        this.chooseFood({ ...response.foods[0], barcode: query });
        return;
      }
      const choices = [...localFoods, ...response.foods];
      this.results.set(choices);
      if (!choices.length) {
        if (code && this.ingredientIndex === null) {
          this.chooseFood(manualFood('', query));
        } else this.catalogMessage.set('Food not found. Enter calories per 100 g and grams eaten manually.');
      }
    } catch {
      if (version !== this.catalogVersion) return;
      if (code && this.ingredientIndex === null) {
        this.chooseFood(manualFood('', query));
        this.labelReason.set('Catalog unavailable. Could not check this barcode.');
        return;
      }
      this.results.set(localFoods);
      this.catalogMessage.set(
        'Catalog unavailable. You can still use a saved food or add it from the label.',
      );
    } finally {
      if (version === this.catalogVersion) this.searching.set(false);
    }
  }

  private getCatalog(code: boolean, query: string, signal: AbortSignal) {
    return firstValueFrom(
      this.api
        .getOnce<{
          foods: Food[];
        }>(code ? `${fromApi}/catalog/${query}` : `${fromApi}/catalog`, {
          params: code ? {} : { q: query },
          timeout: 8_000,
        })
        .pipe(takeUntilDestroyed(this.destroy), takeUntil(fromEvent(signal, 'abort'))),
    );
  }

  private validFood(food: Food) {
    return (
      !!food.name.trim() &&
      (!food.barcode || barcodePattern.test(food.barcode)) &&
      Object.values(food.values).every(
        (value) => value === null || (Number.isFinite(value) && value >= 0 && value <= 100_000),
      )
    );
  }
  private validAmount(amount: number | null): amount is number {
    return amount !== null && Number.isFinite(amount) && amount > 0 && amount <= 100_000;
  }
  private async write(records: NutritionRecord[]) {
    if (this.busy() || !this.currentOwner()) return false;
    const entry = records[0];
    const canQueue = records.length === 1 && entry.kind === 'entry' &&
      !this.records().some(row => row.id === entry.id);
    this.busy.set(true);
    this.editorError.set('');
    try {
      if ((canQueue && this.offline()) || navigator.onLine === false) throw new HttpErrorResponse({status: 0});
      const response = await firstValueFrom(
        this.api.put<{ records: NutritionRecord[] }>(fromApi, records).pipe(timeout(canQueue ? diaryTimeout : 60_000)),
      );
      if (!this.currentOwner()) return false;
      this.records.update(rows => mergeDiary(rows, response.records));
      this.remember();
      return true;
    } catch (error) {
      if (networkFailure(error) && this.currentOwner() && canQueue && this.cache.enqueue(entry)) {
        this.pending.set(this.cache.pending());
        this.records.update(rows => mergeDiary(rows, [entry]));
        this.offline.set(true);
        return true;
      }
      if (this.alive) this.editorError.set('Could not save. Check your connection and try again.');
      return false;
    } finally {
      this.busy.set(false);
    }
  }
  async saveEntry() {
    if (this.favoriteRequest) {
      const selection = this.entryId;
      await this.favoriteRequest;
      if (selection !== this.entryId || !this.currentOwner()) return;
    }
    const food = this.food();
    if (this.labelOnly() && (food.values.kcal == null || !this.validAmount(this.amount))) {
      this.editorError.set('Enter calories per 100 g and grams eaten.');
      return;
    }
    if (!this.validFood(food) || food.values.kcal === null || !this.validAmount(this.amount)) {
      this.editorError.set('Enter the food name, portion and calories from the label.');
      return;
    }
    const existing = this.library().find(
      (row): row is SavedFood =>
        row.kind === 'food' && !!food.barcode && barcodeKey(row.food.barcode) === barcodeKey(food.barcode),
    );
    const entry: FoodEntry = {
      kind: 'entry',
      id: this.editId ?? this.entryId,
      date: this.date(),
      meal: this.activeMeal(),
      food,
      amount: this.amount,
    };
    const rows: NutritionRecord[] = [entry];
    if (food.barcode && food.barcode !== this.removedBarcode && food.origin === 'manual' && !this.offline() && navigator.onLine !== false)
      rows.push({
        kind: 'food',
        id: existing?.id ?? this.favoriteId,
        name: food.name,
        food,
      });
    await this.logEntries(rows);
  }

  private async logEntries(rows: NutritionRecord[]) {
    const entry = rows[0];
    if (entry?.kind !== 'entry') return;
    const origin=document.activeElement?.getBoundingClientRect();
    const before = this.totals();
    const previous = before.values.kcal;
    const mealBefore = summarize(this.entriesFor(entry.date, entry.meal)).values.kcal;
    if (await this.write(rows)) {
      this.close();
      this.ringMacros.set(false);
      if (this.alive && entry.date === this.date() && this.totals().values.kcal > previous) {
        vibrate('calories');
      }
      this.animateEntry(entry, before, mealBefore);
      requestAnimationFrame(()=>{if(this.alive)fly(this.dailySummary()?.nativeElement.querySelector(".calorie-ring")??null,"+",origin?.width?origin:undefined)});
    }
  }

  readonly ringMacros=signal(false);
  readonly animatedCalories = signal<number | null>(null);
  private calorieFrame = 0;
  readonly animatedMeal = signal<{meal: FoodEntry['meal']; kcal: number} | null>(null);
  readonly animatedTotal = signal<ReturnType<typeof summarize> | null>(null);
  private animateEntry(entry: FoodEntry, before: ReturnType<typeof summarize>, mealBefore: number) {
    const previous = before.values.kcal;
    this.animatedTotal.set(null);
    if (!this.alive) return;
    cancelAnimationFrame(this.calorieFrame);
    this.animatedCalories.set(null);
    this.animatedMeal.set(null);
    // Closing a native dialog can restore focus to the button at the bottom of the diary.
    const top = this.diaryTop()?.nativeElement;
    const energy = this.dailySummary()?.nativeElement;
    const showSummary = () => {
      top?.scrollIntoView?.({ block: 'start', behavior: 'instant' });
      if (energy && energy.getBoundingClientRect().bottom > window.innerHeight - 80) {
        energy.scrollIntoView?.({ block: 'center', behavior: 'instant' });
      }
    };
    showSummary();
    if (!window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches ||
        typeof Element.prototype.animate !== 'function') return;
    let start = 0;
    const total = this.totals().values.kcal;
    const mealTotal = summarize(this.entriesFor(entry.date, entry.meal)).values.kcal;
    this.animatedCalories.set(previous);
    const tick = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / 700));
      if (t === 1 || entry.date !== this.date() || total !== this.totals().values.kcal) {
        this.animatedTotal.set(null);
        this.animatedCalories.set(null);
        this.animatedMeal.set(null);
        return;
      }
      const fraction = 1 - (1 - t) ** 3;
      const current = this.totals();
      const values = {...current.values};
      for (const key of ['kcal', 'protein', 'carbs', 'fat'] as const) {
        values[key] = before.values[key] + (current.values[key] - before.values[key]) * fraction;
      }
      this.animatedTotal.set({...current, values});
      this.animatedCalories.set(values.kcal);
      this.animatedMeal.set({meal:entry.meal, kcal:mealBefore + (mealTotal - mealBefore) * fraction});
      this.calorieFrame = requestAnimationFrame(tick);
    };
    this.calorieFrame = requestAnimationFrame(now => {
      if (!this.alive) return;
      showSummary();
      start = now;
      tick(now);
      if (innerWidth <= 900) {
        top?.querySelector('.apple-leaf')?.animate(
          [{rotate:'0deg'}, {rotate:'-28deg'}, {rotate:'9deg'}, {rotate:'0deg'}], {duration:520});
        const button = top?.parentElement?.querySelector('.main-actions .primary');
        button?.querySelector('.add-symbol')?.animate(
          [{opacity:1}, {opacity:0,offset:.12}, {opacity:0,offset:.85}, {opacity:1}], {duration:920});
        button?.querySelector('.confirm-symbol')?.animate(
          [{opacity:0,scale:'.45'}, {opacity:1,scale:'1.2',offset:.2}, {opacity:1,scale:'1',offset:.32},
           {opacity:1,scale:'1',offset:.8}, {opacity:0,scale:'.8'}], {duration:920});
        return;
      }
      energy?.animate([
        { transform: 'scale(1)' }, { transform: 'scale(1.035)', offset: .36 }, { transform: 'scale(1)' }
      ], { duration: 580, easing: 'ease-out' });
      const row = document.querySelector<HTMLElement>('[data-food-id="' + CSS.escape(entry.id) + '"]');
      if (row && innerWidth > 900 && row.getBoundingClientRect().top < innerHeight) {
        row.animate([{ translate: '0 12px', opacity: 0 }, { translate: '0 0', opacity: 1 }],
          { duration: 420, easing: 'ease-out' });
      }
    });
  }
  readonly savedFavorite = computed(() => {
    const food = this.food();
    return this.library().find(row => row.kind === 'food' &&
      (food.barcode ? barcodeKey(row.food.barcode) === barcodeKey(food.barcode) : row.name === food.name));
  });

  readonly favoritePending = signal(false);
  private favoriteRequest?: Promise<void>;
  private removedBarcode = '';

  favorite() {
    if (this.busy() || !this.currentOwner()) return;
    if (this.favoritePending()) return this.favoriteRequest;
    this.favoritePending.set(true);
    this.favoriteRequest = this.toggleFavorite().finally(() => {
      this.favoritePending.set(false);
      this.favoriteRequest = undefined;
    });
    return this.favoriteRequest;
  }

  private async toggleFavorite() {
    const food = this.food();
    const saved = this.savedFavorite();
    const selection = this.favoriteId;
    this.editorError.set('');
    try {
      if (saved) {
        await firstValueFrom(this.api.delete(fromApi + '/' + saved.id).pipe(timeout(diaryTimeout)));
        if (!this.currentOwner()) return;
        this.records.update(rows => rows.filter(row => row.id !== saved.id));
        if (selection === this.favoriteId) {
          this.removedBarcode = food.barcode ?? '';
          this.favoriteId = crypto.randomUUID();
        }
      } else {
        if (!this.validFood(food) || food.values.kcal === null) {
          this.editorError.set('Enter the food name and calories before saving.');
          return;
        }
        const item: SavedFood = { kind: 'food', id: selection, name: food.name, food };
        const response = await firstValueFrom(
          this.api.put<{ records: NutritionRecord[] }>(fromApi, [item]).pipe(timeout(diaryTimeout)),
        );
        if (!this.currentOwner()) return;
        this.records.update(rows => mergeDiary(rows, response.records));
        if (selection === this.favoriteId) this.removedBarcode = '';
      }
      this.remember();
    } catch {
      if (this.currentOwner() && selection === this.favoriteId)
        this.editorError.set('Could not update favorites. Please try again.');
    }
  }
  async remove(id: string) {
    if (this.busy() || !this.currentOwner() || this.pending().some(row => row.id === id)) return;
    this.busy.set(true);
    this.editorError.set('');
    let removed = false;
    try {
      await firstValueFrom(this.api.delete(`${fromApi}/${id}`));
      if (!this.currentOwner()) return;
      this.records.update((rows) => rows.filter((row) => row.id !== id));
      this.remember();
      removed = true;
    } catch {
      this.editorError.set('Could not remove this item. Try again.');
    } finally {
      this.busy.set(false);
    }
    if (removed && this.editId === id && this.alive) this.close();
  }

  private async transferItems(items: (Portion & {meal?: Meal})[], key: string, preserveMeals = false) {
    if (!items.length || items.length > 100) {
      this.editorError.set('Choose between 1 and 100 foods.');
      return;
    }
    const transferKey = `${this.date()}:${this.activeMeal()}:${key}`;
    if (this.transfer?.key !== transferKey) {
      this.transfer = {
        key: transferKey,
        records: items.map(
          ({ food, amount, meal }): FoodEntry => ({
            id: crypto.randomUUID(),
            kind: 'entry',
            date: this.date(),
            meal: preserveMeals && meal ? meal : this.activeMeal(),
            food,
            amount,
          }),
        ),
      };
    }
    await this.logEntries(this.transfer.records);
  }

  async copyMeal() {
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(this.copiedDate) ||
      this.copiedDate < '1900-01-01' ||
      this.copiedDate >= this.date() ||
      this.busy()
    )
      return;
    const sourceDate = this.copiedDate;
    const sourceMeal = this.copiedMeal;
    let entries: FoodEntry[];
    this.busy.set(true);
    try {
      const data = await firstValueFrom(
        this.api.getOnce<{ records: NutritionRecord[] }>(fromApi, {
          params: { from: sourceDate, to: sourceDate },
          timeout: 20_000,
        }),
      );
      if (!this.alive) return;
      entries = data.records.filter(
        (row): row is FoodEntry =>
          row.kind === 'entry' && row.date === sourceDate && (sourceMeal === 'day' || row.meal === sourceMeal),
      );
    } catch {
      this.editorError.set('Could not read that day. Try again.');
      return;
    } finally {
      this.busy.set(false);
    }
    if (!entries.length) {
      this.editorError.set('No foods logged for that selection.');
      return;
    }
    await this.transferItems(entries, `${sourceDate}:${sourceMeal}`, sourceMeal === 'day');
  }

  async saveMeal() {
    const name = this.name.trim();
    const items = this.entriesFor(this.date(), this.activeMeal()).map(({ amount, food }) => ({
      amount,
      food,
    }));
    if (!name || !items.length || items.length > 100) {
      this.editorError.set('Name a meal with up to 100 foods.');
      return;
    }
    const row: SavedMeal = {
      id: this.transfer?.records[0].id ?? crypto.randomUUID(),
      name,
      kind: 'meal',
      items,
    };
    this.transfer = { key: 'save-meal', records: [row] };
    if (await this.write([row])) this.close();
  }
  addSavedMeal(meal: SavedMeal) {
    return this.transferItems(meal.items, meal.id);
  }

  private emptyRecipe(): Recipe {
    return {
      id: crypto.randomUUID(),
      kind: 'recipe',
      name: '',
      ingredients: [],
      servings: 1,
      cookedGrams: null,
    };
  }
  openRecipe(row?: Recipe) {
    this.editorError.set('');
    this.recipe.set(row ? structuredClone(row) : this.emptyRecipe());
    this.recipeUrl = '';
    this.recipeNotes = [];
    this.pane.set('recipe');
  }
  patchRecipe(patch: Partial<Recipe>) {
    this.recipe.update((recipe) => ({ ...recipe, ...patch }));
  }
  addIngredient(food = manualFood()) {
    if (this.recipe().ingredients.length >= 100) return;
    this.patchRecipe({
      ingredients: [
        ...this.recipe().ingredients,
        { food, amount: food.basis === 'serving' ? 1 : 100 },
      ],
    });
    this.recipeNotes.push('');
  }
  findIngredient(index: number) {
    this.ingredientIndex = index;
    this.searchOpen.set(true);
    this.query = this.recipe().ingredients[index].food.name;
    this.results.set([]);
    this.catalogMessage.set('');
    this.editorError.set('');
    this.pane.set('find');
  }
  returnToRecipe() {
    this.invalidateCatalog();
    this.stopCamera();
    this.ingredientIndex = null;
    this.editorError.set('');
    this.pane.set('recipe');
  }
  patchIngredientFood(index: number, patch: Partial<Food>) {
    this.patchIngredient(index, { food: { ...this.recipe().ingredients[index].food, ...patch } });
  }
  patchIngredientNutrient(index: number, key: keyof Food['values'], value: number | null) {
    this.patchIngredientFood(index, {
      values: { ...this.recipe().ingredients[index].food.values, [key]: value },
    });
  }
  patchIngredient(index: number, patch: Partial<Portion>) {
    this.patchRecipe({
      ingredients: this.recipe().ingredients.map((row, i) =>
        i === index ? { ...row, ...patch } : row,
      ),
    });
  }
  removeIngredient(index: number) {
    this.patchRecipe({ ingredients: this.recipe().ingredients.filter((_, i) => i !== index) });
    this.recipeNotes.splice(index, 1);
  }
  async importRecipe() {
    if (this.importsBusy() || !this.recipeUrl.trim() || this.recipe().ingredients.length) return;
    this.importsBusy.set(true);
    this.editorError.set('');
    const id = this.recipe().id;
    try {
      const result = await firstValueFrom(
        this.api.post<ImportedRecipe>(`${fromApi}/recipe-import`, { url: this.recipeUrl.trim() }),
      );
      if (
        !this.alive ||
        !this.dialog().nativeElement.open ||
        this.recipe().id !== id ||
        this.pane() !== 'recipe'
      )
        return;
      this.recipeNotes = result.ingredients;
      const ingredients = result.ingredients.map((line) => {
        const match = line.match(/^(\d+(?:[.,]\d+)?)\s*(kg|ml|g|l)\b\s*(?:of\s+|de\s+)?(.+)/i);
        if (!match) return { food: manualFood(line.slice(0, 160)), amount: 1 };
        const unit = match[2].toLowerCase();
        return {
          food: {
            ...manualFood(match[3].slice(0, 160)),
            basis: unit === 'ml' || unit === 'l' ? ('ml' as const) : ('g' as const),
          },
          amount: Number(match[1].replace(',', '.')) * (unit === 'kg' || unit === 'l' ? 1000 : 1),
        };
      });
      this.patchRecipe({ name: result.name, servings: result.servings ?? 1, ingredients });
    } catch {
      if (
        this.alive &&
        this.dialog().nativeElement.open &&
        this.recipe().id === id &&
        this.pane() === 'recipe'
      ) {
        this.editorError.set(
          'Could not read a recipe from that link. You can add the ingredients yourself.',
        );
      }
    } finally {
      this.importsBusy.set(false);
    }
  }
  async saveRecipe() {
    const recipe = this.recipe();
    if (
      !recipe.name.trim() ||
      !recipe.ingredients.length ||
      !Number.isInteger(recipe.servings) ||
      recipe.servings < 1 ||
      recipe.servings > 1000 ||
      (recipe.cookedGrams !== null && !this.validAmount(recipe.cookedGrams)) ||
      recipe.ingredients.some((row) => !this.validFood(row.food) || !this.validAmount(row.amount))
    ) {
      this.editorError.set('Enter a recipe name, portions and valid ingredient amounts.');
      return;
    }
    if (await this.write([recipe])) {
      this.editorError.set('');
      this.pane.set('library');
    }
  }
  logRecipe(recipe: Recipe, byWeight: boolean) {
    this.chooseFood(recipeFood(recipe, byWeight));
  }

  async checkSuggestion() {
    if (this.offline()) { this.error.set('Sync your diary before reviewing your target.'); return; }
    const profile = this.profile.profile(),
      target = this.target();
    if (!profile || !target || this.busy() || this.date() !== this.today) return;
    const reviewDate = profile.nutritionCalorieReviewDate;
    if (reviewDate && reviewDate > moveDate(this.today, -7)) {
      this.error.set('Your calorie target was reviewed this week.');
      return;
    }
    this.busy.set(true);
    this.error.set('');
    try {
      const weights = await firstValueFrom(
        this.weight.getEntries().pipe(takeUntilDestroyed(this.destroy)),
      );
      const suggestion = suggestTarget(this.records(), weights, this.today, profile, target);
      this.suggestion.set(suggestion);
      if (!suggestion)
        this.error.set(
          'A suggestion needs 21 complete food days and at least four weigh-ins in each end week. With enough data, small differences keep your current target.',
        );
    } catch {
      this.error.set('Could not check your weight history. Try again.');
    } finally {
      this.busy.set(false);
    }
  }
  async applySuggestion() {
    const target = this.suggestion();
    if (!target || this.busy()) return;
    this.busy.set(true);
    try {
      await firstValueFrom(
        this.profile.patch({
          nutritionCalorieOverride: target,
          nutritionCalorieReviewDate: this.today,
        }),
      );
      this.suggestion.set(null);
    } catch {
      this.error.set('Could not update your calorie target. Try again.');
    } finally {
      this.busy.set(false);
    }
  }
}
