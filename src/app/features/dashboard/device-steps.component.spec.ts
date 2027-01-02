import { vi } from 'vitest';
// Angular can preload the native plugin while collecting other test bundles.
// Register the fake before evaluating either module that reads the plugin.
type Bridge = typeof import('../../core/services/device-activity');
let deviceActivity: Bridge['deviceActivity'];
let listenForShortcuts: Bridge['listenForShortcuts'];
let DeviceStepsComponent: typeof import('./device-steps.component')['DeviceStepsComponent'];

beforeAll(async () => {
  vi.resetModules();
  vi.doMock('@capacitor/core', () => ({
    Capacitor: { getPlatform: () => 'android', isNativePlatform: () => true },
    registerPlugin: () => ({ setLanguage: vi.fn(), available: vi.fn(), readToday: vi.fn(), addListener: vi.fn() }),
  }));
  ({ deviceActivity, listenForShortcuts } = await import('../../core/services/device-activity'));
  ({ DeviceStepsComponent } = await import('./device-steps.component'));
});
afterAll(() => {
  vi.doUnmock('@capacitor/core');
  vi.resetModules();
});
beforeEach(() => { vi.resetAllMocks(); });

it('waits for explicit action, preserves a real zero and handles unavailable data', async () => {
  vi.mocked(deviceActivity.available).mockResolvedValue({enabled: true});
  const steps = new DeviceStepsComponent();
  await steps.ngOnInit();
  expect(deviceActivity.readToday).not.toHaveBeenCalled();
  vi.mocked(deviceActivity.readToday).mockResolvedValueOnce({count: 0}).mockResolvedValueOnce(undefined);
  await steps.read();
  expect(steps.status()).toContain('0 steps');
  await steps.read();
  expect(steps.status()).toContain('No step data');
  vi.mocked(deviceActivity.readToday).mockRejectedValueOnce(new Error());
  await steps.read();
  expect(steps.status()).toContain('Check access');
  expect(steps.busy()).toBe(false);
});

it('limits widget navigation to the two shortcut destinations', async () => {
  const open = vi.fn();
  vi.mocked(deviceActivity.setLanguage).mockResolvedValue(undefined);
  vi.mocked(deviceActivity.addListener).mockResolvedValue({remove: async () => {}});
  await listenForShortcuts(open);
  expect(deviceActivity.setLanguage).toHaveBeenCalledWith({ language: (await import('../../i18n/language')).language });
  const send = vi.mocked(deviceActivity.addListener).mock.calls[0][1];
  for (const page of ['nutrition', 'settings', 'workouts', 'https://example.org']) send({page});
  expect(open.mock.calls).toEqual([['/nutrition'], ['/workouts']]);
});
