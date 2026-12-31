import { onTestFinished, vi } from 'vitest';
import { preferPortrait } from './portrait';

describe('portrait display', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('retries a rejected lock on the first gesture, without blocking startup', async () => {
    const lock = vi.fn().mockRejectedValue(new Error('not supported'));
    const orientation = Object.assign(new EventTarget(), { type: 'portrait-primary', lock });
    vi.stubGlobal('screen', { orientation });
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    onTestFinished(preferPortrait());
    expect(lock).toHaveBeenCalledWith('portrait');
    document.dispatchEvent(new Event('pointerup'));
    document.dispatchEvent(new Event('pointerup'));
    expect(lock).toHaveBeenCalledTimes(2);
    window.dispatchEvent(new Event('resize'));
    expect(document.querySelector('.portrait-hint')).toBeNull();
    await Promise.resolve();
  });

  it('leaves landscape desktop sessions alone', () => {
    const lock = vi.fn();
    vi.stubGlobal('screen', { orientation: Object.assign(new EventTarget(), { type: 'landscape-primary', lock }) });
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    onTestFinished(preferPortrait());
    document.dispatchEvent(new Event('pointerup'));
    expect(lock).not.toHaveBeenCalled();
    expect(document.querySelector('.portrait-hint')).toBeNull();
  });
});
