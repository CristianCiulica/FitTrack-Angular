import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export interface DeviceActivity {
  haptic(options: {cue: string}): Promise<void>;
  available(): Promise<{ enabled: boolean }>;
  readToday(): Promise<{ count?: number } | undefined>;
  addListener(event: 'shortcut', callback: (data: {page: string}) => void): Promise<PluginListenerHandle>;
}

export const deviceActivity = registerPlugin<DeviceActivity>('FitTrackDevice');

export function listenForShortcuts(open: (path: string) => void) {
  if (!Capacitor.isNativePlatform()) return;
  return deviceActivity.addListener('shortcut', ({ page }) => {
    if (page === 'nutrition' || page === 'workouts') open('/' + page);
  }).catch(() => undefined);
}
