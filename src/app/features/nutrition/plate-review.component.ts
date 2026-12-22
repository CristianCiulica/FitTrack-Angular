import {
  Component,
  HostListener,
  computed,
  DestroyRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { DecimalPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ApiService } from '../../core/services/api.service';
import { FoodEntry, nutrientKeys, Nutrients } from '../../core/models/nutrition.model';
import { summarize } from './nutrition-math';

type Item = { name: string; grams: number; id: string } & Record<keyof Nutrients, number>;
type Estimate = { items: Omit<Item, 'id'>[]; uncertainty: string };
export type PlateRow = Pick<FoodEntry, 'id' | 'amount' | 'food'>;

export function portions(items: Item[]): PlateRow[] {
  return items.map(({ id, name, grams, kcal, protein, carbs, fat }) => ({
    id,
    amount: grams,
    food: {
      name: name.trim(),
      origin: 'manual',
      basis: 'g',
      brand: 'Photo estimate',
      values: { kcal, protein, carbs, fat },
    },
  }));
}

// Allocate tenths of a gram by largest remainder. Always start from the
// original estimates so repeated weight changes cannot accumulate rounding.
export function distributeWeight(items: Item[], grams: number): Item[] {
  const sum = items.reduce((n, item) => n + item.grams, 0);
  if (!sum || !grams) return items;
  const target = Math.round(grams * 10);
  const exact = items.map((i) => (target * i.grams) / sum);
  const units = exact.map(Math.floor);
  const extra = target - units.reduce((a, b) => a + b, 0);
  const order = items.map((_, i) => i).sort((a, b) => exact[b] - units[b] - (exact[a] - units[a]));
  for (const index of order.slice(0, extra)) units[index]++;
  return items.map((item, i) => ({ ...item, grams: units[i] / 10 }));
}

async function preparePhoto(file: File) {
  if (!file.type.startsWith('image/') || file.type.includes('svg') || file.size > 16 * 1024 * 1024)
    throw new Error('Unsupported photo');
  const source = new Image();
  const url = URL.createObjectURL(file);
  try {
    source.src = url;
    await source.decode();
    const scale = Math.min(1, 768 / Math.max(source.naturalWidth, source.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(source.naturalWidth * scale);
    canvas.height = Math.round(source.naturalHeight * scale);
    const context = canvas.getContext('2d');
    if (!context || !canvas.width || !canvas.height) throw new Error('Invalid image');
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
    // Only the rendered pixels are sent, never the original or its EXIF metadata.
    return canvas.toDataURL('image/jpeg', 0.78);
  } finally {
    URL.revokeObjectURL(url);
  }
}

@Component({
  selector: 'app-plate-review',
  imports: [FormsModule, DecimalPipe],
  templateUrl: './plate-review.component.html',
  styleUrl: './plate-review.component.scss',
})
export class PlateReviewComponent {
  private readonly api = inject(ApiService);
  private readonly destroy = inject(DestroyRef);
  readonly meal = input('');
  readonly saving = input(false);
  readonly confirmed = output<PlateRow[]>();
  readonly image = signal('');
  readonly status = signal('');
  readonly loading = signal(false);
  readonly items = signal<Item[]>([]);
  readonly keys = nutrientKeys;
  readonly macros = ['protein', 'carbs', 'fat'] as const;
  readonly monthlyBlocked = signal(false);
  readonly remaining = signal<number | null>(null);
  readonly analyzed = signal(false);
  readonly correcting = signal(false);
  readonly correction = signal('');
  readonly correctionAvailable = signal(false);
  readonly corrected = signal(false);
  readonly label = computed(() => this.correction().trim().replace(/ +/g, ' '));
  readonly words = computed(() => (this.label() ? this.label().split(/[ '-]/).length : 0));
  readonly validCorrection = computed(
    () =>
      this.correction().length <= 40 &&
      /^[\p{L}\p{M}\p{N}]+(?:[ '-][\p{L}\p{M}\p{N}]+){0,4}$/u.test(this.label()) &&
      /\p{L}/u.test(this.label()),
  );
  private quotaVersion = 0;
  ngOnInit() {
    this.refreshQuota();
  }

  @HostListener('document:visibilitychange')
  refreshQuota() {
    if (document.hidden) return;
    const version = ++this.quotaVersion;
    this.api
      .getOnce<{ remaining: number; correctionAvailable?: boolean; monthlyBlocked?: boolean }>(
        '/nutrition/plate',
        {
          timeout: 8000,
        },
      )
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: ({ remaining, correctionAvailable, monthlyBlocked }) => {
          if (version !== this.quotaVersion) return;
          this.monthlyBlocked.set(!!monthlyBlocked);
          this.remaining.set(Number.isInteger(remaining) ? remaining : null);
          this.correctionAvailable.set(correctionAvailable === true && remaining > 0);
        },
        error: () => {
          if (version === this.quotaVersion) this.remaining.set(null);
        },
      });
  }
  readonly weight = signal('');
  readonly grams = computed(() => {
    const value = this.weight().trim().replace(',', '.');
    if (!value) return 0;
    return /^\d{1,4}(?:\.\d)?$/.test(value) && +value > 0 && +value <= 5000 ? +value : -1;
  });
  readonly rows = computed(() => distributeWeight(this.items(), Math.max(0, this.grams())));
  readonly totalWeight = computed(() => this.rows().reduce((sum, item) => sum + item.grams, 0));
  readonly totals = computed(() => summarize(portions(this.rows())).values);
  readonly valid = computed(
    () =>
      this.grams() >= 0 &&
      this.rows().length > 0 &&
      this.rows().every(
        (item) =>
          item.name.trim() &&
          item.grams > 0 &&
          item.grams <= 5000 &&
          nutrientKeys.every(
            (key) =>
              Number.isFinite(item[key]) &&
              item[key] >= 0 &&
              item[key] <= (key === 'kcal' ? 950 : 100),
          ),
      ),
  );

  async choose(file?: File) {
    if (!file || this.loading() || this.saving()) return;
    if (this.image()) this.weight.set('');
    this.analyzed.set(false);
    this.correcting.set(false);
    this.corrected.set(false);
    this.correction.set('');
    this.image.set('');
    this.status.set('');
    this.items.set([]);
    this.loading.set(true);
    try {
      this.image.set(await preparePhoto(file));
    } catch {
      this.status.set('Choose a readable photo smaller than 16 MB. Try JPEG or PNG.');
    } finally {
      this.loading.set(false);
    }
  }
  analyze(retry = false) {
    if (
      this.remaining() === 0 ||
      !this.image() ||
      this.loading() ||
      this.saving() ||
      this.grams() < 0
    )
      return;
    if (retry) {
      if (
        !this.analyzed() ||
        !this.correctionAvailable() ||
        !this.validCorrection() ||
        this.corrected()
      )
        return;
    } else if (this.analyzed() || this.items().length) return;
    this.loading.set(true);
    this.status.set('');
    this.api
      .post<Estimate>('/nutrition/plate', {
        image: this.image(),
        ...(this.grams() ? { grams: this.grams() } : {}),
        ...(retry ? { correction: this.label() } : {}),
      })
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (result) => {
          this.refreshQuota();
          this.loading.set(false);
          this.analyzed.set(true);
          this.correcting.set(false);
          this.corrected.set(retry);
          if (!result.items.length) {
            this.status.set(
              retry && this.items().length
                ? 'No better match found. Your previous estimate is unchanged.'
                : 'No food recognized. Try a short correction if available, or log manually.',
            );
            return;
          }
          this.items.set(result.items.map((item) => ({ ...item, id: crypto.randomUUID() })));
        },
        error: (e: HttpErrorResponse) => {
          this.refreshQuota();
          this.loading.set(false);
          this.status.set(
            e.error?.monthlyBlocked
              ? 'Monthly photo budget reached. You can still log food manually.'
              : e.status === 429
                ? retry
                  ? 'No re-estimates left today.'
                  : 'Daily photo limit reached. Try again tomorrow.'
                : 'Could not estimate this meal. Try again or enter it manually.',
          );
        },
      });
  }
  update(row: Item, key: keyof Omit<Item, 'id'>, value: string | number) {
    this.items.update((items) =>
      items.map((item) => (item.id === row.id ? { ...item, [key]: value } : item)),
    );
  }
  remove(row: Item) {
    this.items.update((items) => items.filter((item) => item.id !== row.id));
  }
  confirm() {
    if (this.valid() && !this.saving() && !this.loading())
      this.confirmed.emit(portions(this.rows()));
  }
}
