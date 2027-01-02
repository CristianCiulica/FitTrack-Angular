import { language } from '../../i18n/language';
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export interface DeviceActivity {
  setLanguage(options: { language: string }): Promise<void>;
  haptic(options: {cue: string}): Promise<void>;
  available(): Promise<{ enabled: boolean }>;
  readToday(): Promise<{ count?: number } | undefined>;
  addListener(event: 'shortcut', callback: (data: {page: string}) => void): Promise<PluginListenerHandle>;
}

export const deviceActivity = registerPlugin<DeviceActivity>('FitTrackDevice');

export function listenForShortcuts(open: (path: string) => void) {
  if (!Capacitor.isNativePlatform()) return;
  if (Capacitor.getPlatform() === 'android') {
    void deviceActivity.setLanguage({ language }).catch(() => undefined);
  }
  return deviceActivity.addListener('shortcut', ({ page }) => {
    if (page === 'nutrition' || page === 'workouts') open('/' + page);
  }).catch(() => undefined);
}
