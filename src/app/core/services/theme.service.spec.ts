import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { THEME_STORAGE_KEY, ThemeService } from './theme.service';

describe('Theme preference', () => {
  const originalUrl = window.location.href;
  let systemDark: boolean;
  let changed: (() => void) | undefined;
  const remove = vi.fn();
  beforeEach(() => {
    window.history.replaceState({}, '', '/dashboard');
    localStorage.removeItem(THEME_STORAGE_KEY);
    localStorage.removeItem('fittrack_effects');
    systemDark = false;
    changed = undefined;
    vi.stubGlobal('matchMedia', vi.fn(() => ({
      get matches() { return systemDark; },
      addEventListener: (_event: string, listener: () => void) => { changed = listener; },
      removeEventListener: remove,
    })));
    TestBed.configureTestingModule({});
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    localStorage.removeItem(THEME_STORAGE_KEY);
    localStorage.removeItem('fittrack_effects');
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.removeAttribute('data-effects');
    document.documentElement.removeAttribute('data-renderer');
    document.documentElement.style.removeProperty('color-scheme');
    document.documentElement.style.removeProperty('background-color');
    document.documentElement.style.removeProperty('--page-canvas');
    window.history.replaceState({}, '', originalUrl);
  });
  it.each([
    ['olive', 'dark', '#061b14'],
    ['dark', 'dark', '#000000'],
    ['light', 'light', '#ffffff'],
    ['blue', 'light', '#e3efff'],
  ] as const)('restores the %s phone palette without changing its base scheme', (palette, scheme, color) => {
    systemDark = true;
    const service = TestBed.inject(ThemeService);
    service.setPreference(palette);
    expect(service.preference()).toBe(scheme);
    expect(service.palette()).toBe(palette);
    expect(document.documentElement.style.getPropertyValue('--page-canvas')).toBe(color);
    const saved = localStorage.getItem(THEME_STORAGE_KEY)!;
    service.setPreference('system');
    localStorage.setItem(THEME_STORAGE_KEY, saved);
    window.dispatchEvent(new StorageEvent('storage', { key: THEME_STORAGE_KEY }));
    expect(service.palette()).toBe(palette);
    expect(service.theme()).toBe(scheme);
  });

  it('keeps the existing green mobile background for legacy dark preferences', () => {
    systemDark = true;
    localStorage.setItem(THEME_STORAGE_KEY, 'dark');
    expect(TestBed.inject(ThemeService).palette()).toBe('olive');
  });

  it('reveals from the selected control and cleans up after the transition', async () => {
    const service = TestBed.inject(ThemeService);
    const button = document.createElement('button');
    vi.spyOn(button, 'getBoundingClientRect').mockReturnValue(new DOMRect(30, 50, 80, 60));
    const start = vi.fn((update: () => void) => {
      update();
      return { ready: Promise.resolve(), finished: Promise.resolve(), skipTransition: vi.fn() };
    });
    const previous = document.startViewTransition;
    document.startViewTransition = start as unknown as typeof previous;
    try {
      service.setPreference('dark', button);
      const root = document.documentElement;
      expect(root.style.getPropertyValue('--wipe-center')).toBe('70px 80px');
      expect(root.classList.contains('theme-wipe')).toBe(true);
      expect(service.theme()).toBe('dark');
      await Promise.resolve();
      expect(root.classList.contains('theme-wipe')).toBe(false);
      expect(root.style.getPropertyValue('--wipe-center')).toBe('');
      service.setPreference('dark', button);
      expect(start).toHaveBeenCalledTimes(1);
      vi.stubGlobal('matchMedia', () => ({ matches: true }));
      service.setPreference('light', button);
      expect(start).toHaveBeenCalledTimes(1);
      expect(service.theme()).toBe('light');
    } finally {
      document.startViewTransition = previous;
    }
  });

  it('enforces solid navigation on Android even with a stored Glass preference', () => {
    vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Linux; Android 15)');
    localStorage.setItem('fittrack_effects', 'glass');
    const service = TestBed.inject(ThemeService);
    expect(service.effectStyle()).toBe('blur');
    service.setEffectStyle('glass');
    window.dispatchEvent(new StorageEvent('storage', { key: 'fittrack_effects' }));
    expect(service.effectStyle()).toBe('blur');
    expect(document.documentElement.dataset['renderer']).toBe('solid');
    expect(service.useSimpleControls()).toBe(true);
  });
  it('honours reduced transparency independently of theme', () => {
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: q.includes('reduced-transparency'), addEventListener: vi.fn(), removeEventListener: vi.fn(),
    }));
    const service = TestBed.inject(ThemeService);
    service.setPreference('dark');
    expect(service.useSimpleControls()).toBe(true);
    expect(document.documentElement.dataset['renderer']).toBe('solid');
  });
  it('restores a persisted preference and applies the native color scheme', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'dark');
    const service = TestBed.inject(ThemeService);
    expect(service.preference()).toBe('dark');
    expect(service.theme()).toBe('dark');
    expect(document.documentElement.dataset['theme']).toBe('dark');
    expect(document.documentElement.style.colorScheme).toBe('dark');
  });
  it('follows live system changes only in Auto and applies Auto immediately', () => {
    const service = TestBed.inject(ThemeService);
    expect(service.preference()).toBe('system');
    systemDark = true;
    changed?.();
    expect(service.theme()).toBe('dark');
    service.setPreference('light');
    changed?.();
    expect(service.theme()).toBe('light');
    service.setPreference('system');
    expect(service.theme()).toBe('dark');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('system');
  });
  it('continues working when browser storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('Blocked'); });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Blocked'); });
    const service = TestBed.inject(ThemeService);
    expect(() => service.setPreference('dark')).not.toThrow();
    expect(service.theme()).toBe('dark');
  });
  it('restores the rendering preference and keeps it independent of the colour theme', () => {
    localStorage.setItem('fittrack_effects', 'blur');
    const service = TestBed.inject(ThemeService);
    service.setPreference('dark');
    expect(document.documentElement.dataset['effects']).toBe('blur');
    service.setEffectStyle('glass');
    expect(localStorage.getItem('fittrack_effects')).toBe('glass');
    localStorage.setItem('fittrack_effects', 'blur');
    window.dispatchEvent(new StorageEvent('storage', { key: 'fittrack_effects' }));
    expect(service.effectStyle()).toBe('blur');
    expect(service.theme()).toBe('dark');
  });
  it('respects the saved theme on a direct visit to login', () => {
    window.history.replaceState({}, '', '/auth/login');
    localStorage.setItem(THEME_STORAGE_KEY, 'dark');
    expect(TestBed.inject(ThemeService).theme()).toBe('dark');
  });
  it('synchronizes other tabs and falls back to Auto for an invalid stored value', () => {
    const service = TestBed.inject(ThemeService);
    localStorage.setItem(THEME_STORAGE_KEY, 'dark');
    window.dispatchEvent(new StorageEvent('storage', { key: THEME_STORAGE_KEY }));
    expect(service.theme()).toBe('dark');
    localStorage.setItem(THEME_STORAGE_KEY, 'invalid');
    window.dispatchEvent(new StorageEvent('storage', { key: THEME_STORAGE_KEY }));
    expect(service.preference()).toBe('system');
    expect(service.theme()).toBe('light');
  });
});
