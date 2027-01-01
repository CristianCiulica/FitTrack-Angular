import { Capacitor } from '@capacitor/core';
import { lightweightGlass } from '../utils/glass-support';
import { DOCUMENT } from '@angular/common';
import { computed, DestroyRef, Injectable, inject, signal } from '@angular/core';

export type ThemePreference = 'light' | 'dark' | 'system';
export const mobileThemes = ['olive', 'dark', 'light', 'blue'] as const;
type Palette = typeof mobileThemes[number];
type Choice = Palette | 'system';
const canvasColors: Record<Palette, string> = {
  olive: '#061b14', dark: '#000000', light: '#ffffff', blue: '#e3efff',
};
function baseTheme(choice: Choice): ThemePreference {
  return choice === 'olive' ? 'dark' : choice === 'blue' ? 'light' : choice;
}
export type EffectStyle = 'glass' | 'blur';
const EFFECTS_STORAGE_KEY = 'fittrack_effects';
export const THEME_STORAGE_KEY = 'fittrack_theme';

function preference(value: string | null): Choice {
  // Before the four palettes, saved "dark" meant the green canvas on phones.
  if (value === 'dark') return 'olive';
  if (value === 'black') return 'dark';
  return value === 'light' || value === 'blue' || value === 'olive' ? value : 'system';
}


@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly document = inject(DOCUMENT);
  private readonly window = this.document.defaultView;
  private readonly media = this.window?.matchMedia?.('(prefers-color-scheme: dark)');
  private readonly compact = this.window?.matchMedia?.('(max-width: 900px)');
  readonly mobile = signal(this.compact?.matches ?? false);
  private readonly selected = signal<Choice>(this.readPreference());
  readonly isAndroid = lightweightGlass(this.window?.navigator.userAgent ?? '', Capacitor.getPlatform());
  private readonly effects = signal<EffectStyle>(this.readEffects());
  private readonly reduced = this.window?.matchMedia?.('(prefers-reduced-transparency: reduce), (prefers-contrast: more)');
  private readonly reduceTransparency = signal(this.reduced?.matches ?? false);
  readonly useSimpleControls = computed(() => this.mobile() || this.reduceTransparency() || this.effects() === 'blur');
  readonly effectStyle = this.effects.asReadonly();
  private readonly resolved = signal<'light' | 'dark'>('light');

  readonly preference = computed(() => baseTheme(this.selected()));
  readonly palette = computed(() => {
    const choice = this.selected();
    if (!this.mobile()) return this.resolved();
    return choice === 'system' ? (this.resolved() === 'dark' ? 'olive' : 'light') : choice;
  });
  readonly theme = this.resolved.asReadonly();

  constructor() {
    const resize = () => {
      this.mobile.set(this.compact?.matches ?? false);
      this.apply();
    };
    this.compact?.addEventListener('change', resize);
    inject(DestroyRef).onDestroy(() => this.compact?.removeEventListener('change', resize));
    this.apply();
    const systemChanged = () => {
      if (this.selected() === 'system') this.apply();
    };
    const storageChanged = (event: StorageEvent) => {
      if (event.key !== THEME_STORAGE_KEY && event.key !== EFFECTS_STORAGE_KEY && event.key !== null) return;
      if (event.key !== THEME_STORAGE_KEY) this.effects.set(this.readEffects());
      if (event.key !== EFFECTS_STORAGE_KEY) this.selected.set(this.readPreference());
      this.apply();
    };
    const contrastChanged = () => {
      this.reduceTransparency.set(this.reduced?.matches ?? false);
      this.apply();
    };
    this.reduced?.addEventListener('change', contrastChanged);
    this.media?.addEventListener('change', systemChanged);
    this.window?.addEventListener('storage', storageChanged);
    inject(DestroyRef).onDestroy(() => {
      this.reduced?.removeEventListener('change', contrastChanged);
      this.media?.removeEventListener('change', systemChanged);
      this.window?.removeEventListener('storage', storageChanged);
    });
  }

  private wipe?: ViewTransition;
  private choice = 0;

  setPreference(value: Choice, trigger?: EventTarget | null): void {
    const next = value === 'system' ? (this.media?.matches ? 'dark' : 'light') : baseTheme(value);
    const root = this.document.documentElement;
    const choice = ++this.choice;
    this.wipe?.skipTransition();
    if (!(trigger instanceof HTMLElement) || (this.mobile() ? value === this.palette() : next === this.theme()) ||
        !this.document.startViewTransition ||
        this.window?.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      this.commitPreference(value);
      return;
    }
    const bounds = (trigger.querySelector('.appearance-preview, .theme-preview') ?? trigger).getBoundingClientRect();
    const x = bounds.left + bounds.width / 2;
    const y = bounds.top + bounds.height / 2;
    const radius = Math.hypot(Math.max(x, root.clientWidth - x), Math.max(y, root.clientHeight - y));
    root.style.setProperty('--wipe-center', x + 'px ' + y + 'px');
    root.style.setProperty('--wipe-radius', Math.ceil(radius + 2) + 'px');
    root.classList.add('theme-wipe');
    const transition = this.document.startViewTransition(() => {
      if (choice === this.choice) this.commitPreference(value);
    });
    this.wipe = transition;
    // The browser can skip a transition when another choice is made or the page is hidden.
    transition.ready.catch(() => {});
    transition.finished.finally(() => {
      if (this.wipe !== transition) return;
      this.wipe = undefined;
      root.classList.remove('theme-wipe');
      root.style.removeProperty('--wipe-center');
      root.style.removeProperty('--wipe-radius');
    });
  }

  private commitPreference(value: Choice): void {
    this.selected.set(value);
    try {
      this.window?.localStorage.setItem(THEME_STORAGE_KEY, value === 'dark' ? 'black' : value);
    } catch {
      // Appearance still works for this session when browser storage is unavailable.
    }
    this.apply();
  }

  setEffectStyle(style: EffectStyle): void {
    if (this.isAndroid) return;
    this.effects.set(style);
    try { this.window?.localStorage.setItem(EFFECTS_STORAGE_KEY, style); } catch { /* In-memory preference still applies. */ }
    this.apply();
  }

  private readEffects(): EffectStyle {
    if (this.isAndroid) return 'blur';
    try { return this.window?.localStorage.getItem(EFFECTS_STORAGE_KEY) === 'blur' ? 'blur' : 'glass'; }
    catch { return 'glass'; }
  }

  private readPreference(): Choice {
    try {
      return preference(this.window?.localStorage.getItem(THEME_STORAGE_KEY) ?? null);
    } catch {
      return 'system';
    }
  }

  private apply(): void {
    const choice = this.preference();
    const theme = choice === 'system' ? (this.media?.matches ? 'dark' : 'light') : choice;
    this.resolved.set(theme);
    this.document.documentElement.dataset['theme'] = theme;
    this.document.documentElement.dataset['effects'] = this.effects();
    this.document.documentElement.dataset['renderer'] = this.isAndroid || this.reduceTransparency() ? 'solid' : 'default';
    this.document.documentElement.style.colorScheme = theme;
    const canvas = canvasColors[this.palette()];
    this.document.documentElement.style.setProperty('--page-canvas', canvas);
    this.document.documentElement.style.backgroundColor = canvas;
    this.document.querySelector('meta[name="theme-color"]')?.setAttribute('content', canvas);
  }
}
