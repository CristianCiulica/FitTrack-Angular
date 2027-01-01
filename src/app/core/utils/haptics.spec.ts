import { afterEach, describe, expect, it, vi } from 'vitest';
import { feedbackEnabled, setFeedback, vibrate } from './haptics';

describe('Haptic feedback', () => {
  afterEach(() => {
    localStorage.removeItem('fittrack_haptics');
    vi.unstubAllGlobals();
  });

  it('respects the device preference across workout and diary actions', () => {
    const pulse = vi.fn();
    vi.stubGlobal('navigator', { vibrate:pulse });
    setFeedback(false);
    expect(feedbackEnabled()).toBe(false);
    vibrate('confirm');
    vibrate('calories');
    expect(pulse).not.toHaveBeenCalled();
    setFeedback(true);
    expect(pulse).toHaveBeenCalledExactlyOnceWith(6);
    expect(localStorage.getItem('fittrack_haptics')).toBe('on');
  });

  it('does not interrupt a save if vibration is blocked', () => {
    vi.stubGlobal('navigator', {vibrate: () => { throw new Error('Unavailable'); }});
    expect(() => vibrate('confirm')).not.toThrow();
  });
});
