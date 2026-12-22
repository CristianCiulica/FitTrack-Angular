import { Capacitor } from '@capacitor/core';
import { deviceActivity } from '../services/device-activity';

const pulseMs = { confirm: 30, hold: 80, restComplete: 200, calories: 24, selection: 6 } as const;
type Cue = keyof typeof pulseMs;

export function vibrate(cue: Cue): void {
  if (Capacitor.isNativePlatform()) {
    void deviceActivity.haptic({ cue }).catch(() => webFeedback(cue));
    return;
  }
  webFeedback(cue);
}

function webFeedback(cue: Cue): void {
  const nav = globalThis.navigator;
  if (nav?.vibrate) {
    nav.vibrate(pulseMs[cue]);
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
