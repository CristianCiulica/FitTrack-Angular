import { Capacitor } from '@capacitor/core';
import { deviceActivity } from '../services/device-activity';

const pulseMs = { confirm: 30, hold: 80, restComplete: 200, calories: 24, selection: 6 } as const;
type Cue = keyof typeof pulseMs;

export function vibrate(cue: Cue): void {
  if (!feedbackEnabled()) return;
  if (Capacitor.isNativePlatform()) {
    void deviceActivity.haptic({ cue }).catch(() => webFeedback(cue));
    return;
  }
  webFeedback(cue);
}

function webFeedback(cue: Cue): void {
  const nav = globalThis.navigator;
  if (nav?.vibrate) {
    try { nav.vibrate(pulseMs[cue]); } catch { /* Optional feedback must not interrupt logging. */ }
    return;
  }
  // Safari offers switch feedback during a user gesture, but no Vibration API.
  if (
    !nav?.userActivation?.isActive ||
    !globalThis.document?.body ||
    !('switch' in HTMLInputElement.prototype)
  )
    return;
  const label = document.createElement('label');
  label.setAttribute('aria-hidden', 'true');
  label.style.cssText = 'position:fixed;inset:0 auto auto 0;opacity:0;pointer-events:none';
  const toggle = document.createElement('input');
  toggle.type = 'checkbox';
  toggle.tabIndex = -1;
  toggle.setAttribute('switch', '');
  label.append(toggle);
  label.onclick = (e) => e.stopPropagation();
  (document.querySelector('dialog[open]') ?? document.body).append(label);
  try {
    label.click();
  } finally {
    label.remove();
  }
}

const feedbackKey = 'fittrack_haptics';
let temporary: boolean | undefined;
export function feedbackEnabled(): boolean {
  if (temporary !== undefined) return temporary;
  try { return localStorage.getItem(feedbackKey) !== 'off'; } catch { return true; }
}
export function setFeedback(enabled: boolean) {
  try {
    localStorage.setItem(feedbackKey, enabled ? 'on' : 'off');
    temporary = undefined;
  } catch { temporary = enabled; }
  if (enabled) vibrate('selection');
}

export function feedbackAvailable() {
  return Capacitor.isNativePlatform() || typeof navigator.vibrate === 'function' ||
    'switch' in HTMLInputElement.prototype;
}

// Limit feedback to intentional changes, never route entry, scrolling or form typing.
export function installSelectionFeedback() {
  if (!feedbackAvailable()) return;
  const mobile = matchMedia('(max-width:900px)');
  let last = -Infinity;
  document.addEventListener('click', event => {
    if (!mobile.matches || !event.isTrusted || !(event.target instanceof Element)) return;
    const button = event.target.closest('button:not(:disabled)');
    if (!button || !button.matches(
      '.calendar-day,.library-tabs button,.history-filters button,.portion-meals button,.portion-units button,' +
      '.photo-meals button,.appearance-option,.segmented button,.weight-ranges button,.badge-choice,' +
      '.assistant-options button,.choice-stack button,.equipment-choice,.weekday-picker button,.duration-picker button,' +
      '.body-legend button,.atlas .pin,ft-water > button'
    )) return;
    if (button.matches('[aria-pressed=true]:not(.weekday-picker button,.equipment-choice)')) return;
    const now = performance.now();
    if (now - last < 80) return;
    last = now;
    vibrate('selection');
  }, {capture:true, passive:true});
}
