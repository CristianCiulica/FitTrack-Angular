import { vi } from 'vitest';
import { primaryCamera, scanFood } from './food-scanner';

describe('Android barcode camera selection', () => {
  const devices = [
    {deviceId:'front', label:'camera2 1, facing front'},
    {deviceId:'wide', label:'camera2 2, facing back'},
    {deviceId:'main', label:'camera2 0, facing back'},
  ];

  it('prefers the primary Samsung lens to the first rear device', () => {
    expect(primaryCamera(devices,'wide')).toBe('main');
  });

  it('avoids an explicitly labelled ultra-wide even if its number is zero', () => {
    expect(primaryCamera([
      {deviceId:'wide', label:'Back Camera 0 · ultra wide'},
      {deviceId:'main', label:'Rear camera 1x'},
    ],'wide')).toBe('main');
  });

  it('keeps the active lens when the browser hides device labels', () => {
    expect(primaryCamera(devices.map(d => ({...d, label:''})),'wide')).toBe('wide');
    expect(primaryCamera([], 'wide')).toBe('wide');
  });
});

it('switches away from an Android ultra-wide, enables focus and stops both streams', async () => {
  const abort = new AbortController();
  const onTorch = vi.fn();
  const primary = {
    getSettings: () => ({ deviceId: 'main' }),
    getCapabilities: () => ({torch:true,focusMode:['continuous'],zoom:{min:1,max:4}}),
    applyConstraints: vi.fn().mockResolvedValue(undefined),
    stop: vi.fn(),
  };
  const wide = { getSettings: () => ({deviceId:'wide'}),stop:vi.fn() };
  const stream = (track: unknown) => ({getTracks:() => [track],getVideoTracks:() => [track]});
  const getUserMedia = vi.fn().mockResolvedValueOnce(stream(wide)).mockResolvedValueOnce(stream(primary));
  const enumerateDevices = vi.fn().mockResolvedValue([
    {kind:'videoinput',deviceId:'wide',label:'Camera2 2, facing back'},
    {kind:'videoinput',deviceId:'main',label:'Camera2 0, facing back'},
  ]);
  const video = {play:vi.fn().mockResolvedValue(undefined)} as unknown as HTMLVideoElement;
  vi.stubGlobal('navigator', {userAgent:'Android',mediaDevices:{enumerateDevices,getUserMedia}});
  try {
    await scanFood(video, document.createElement('div'), abort.signal, vi.fn(), track => {
      onTorch(track);
      abort.abort();
    });
    expect(wide.stop).toHaveBeenCalled();
    expect(getUserMedia).toHaveBeenLastCalledWith(expect.objectContaining({
      video:expect.objectContaining({deviceId:{exact:'main'}}),
    }));
    expect(onTorch).toHaveBeenCalledWith(primary);
    expect(primary.applyConstraints).toHaveBeenCalledWith({advanced:[{focusMode:'continuous'}, {zoom:1}]});
    expect(primary.stop).toHaveBeenCalled();
    expect(video.srcObject).toBeNull();
  } finally { vi.unstubAllGlobals(); }
});
