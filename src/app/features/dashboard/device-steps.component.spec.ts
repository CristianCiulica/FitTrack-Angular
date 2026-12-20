import { vi } from 'vitest';
import { deviceActivity, listenForShortcuts } from '../../core/services/device-activity';
import { DeviceStepsComponent } from './device-steps.component';

vi.mock('@capacitor/core', () => ({
  Capacitor: { getPlatform: () => 'android', isNativePlatform: () => true },
  registerPlugin: () => ({ available: vi.fn(), readToday: vi.fn(), addListener: vi.fn() }),
}));

beforeEach(() => vi.resetAllMocks());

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
  vi.mocked(deviceActivity.addListener).mockResolvedValue({remove: async () => {}});
  await listenForShortcuts(open);
  const send = vi.mocked(deviceActivity.addListener).mock.calls[0][1];
  for (const page of ['nutrition', 'settings', 'workouts', 'https://example.org']) send({page});
  expect(open.mock.calls).toEqual([['/nutrition'], ['/workouts']]);
});
