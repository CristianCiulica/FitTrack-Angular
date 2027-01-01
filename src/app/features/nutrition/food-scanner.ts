import type { DecodeHintType as HintType } from '@zxing/library';
import { registerPlugin } from '@capacitor/core';
import { barcodePattern } from './nutrition-math';

const nativeFoodScanner = registerPlugin<{
  openSettings(): Promise<void>;
  scan(): Promise<{ code?: string; upce?: boolean }>;
}>('FitTrackFoodScanner');

export function openAndroidCameraSettings(): Promise<void> {
  return nativeFoodScanner.openSettings();
}

export async function scanAndroidFood(): Promise<string | undefined> {
  try {
    const { code, upce } = await nativeFoodScanner.scan();
    return code && upce ? expandUpce(code) : code;
  } catch (error) {
    if ((error as { code?: string })?.code === 'CAMERA_DENIED') {
      throw new DOMException('Camera permission denied.', 'NotAllowedError');
    }
    throw error;
  }
}

export function scannerCrop(video: HTMLVideoElement, frame: HTMLElement) {
  const preview = video.getBoundingClientRect();
  const guide = frame.getBoundingClientRect();
  if (!preview.width || !preview.height || !video.videoWidth || !video.videoHeight) return null;

  // Reverse object-fit: cover so decoding uses the same part of the camera image as the guide.
  const scale = Math.max(preview.width / video.videoWidth, preview.height / video.videoHeight);
  const offsetX = (video.videoWidth - preview.width / scale) / 2;
  const offsetY = (video.videoHeight - preview.height / scale) / 2;
  const margin = guide.width * 0.06;
  const x = Math.max(0, offsetX + (guide.left - preview.left - margin) / scale);
  const y = Math.max(0, offsetY + (guide.top - preview.top) / scale);
  const width = Math.min(video.videoWidth - x, (guide.width + 2 * margin) / scale);
  const height = Math.min(video.videoHeight - y, guide.height / scale);
  return width > 0 && height > 0 ? { x, y, width, height } : null;
}

export type CameraOption = Pick<MediaDeviceInfo, 'deviceId' | 'label'>;

interface CameraCapabilities extends MediaTrackCapabilities {
  torch?: boolean;
  focusMode?: string[];
  zoom?: { min: number; max: number };
}

const rear = /back|rear|environment|arrière|trasera|spate/i;
const front = /front|user|selfie|facetime/i;

export function primaryCamera(devices: CameraOption[], current: string) {
  function rank({ label, deviceId }: CameraOption) {
    // Android usually exposes the logical, autofocus rear camera as camera2 0.
    // Avoid relying on enumeration order when multiple physical lenses are listed.
    if (front.test(label)) return -10;
    if (/ultra|0[.,][4567]\s*[×x]|telephoto|macro|depth|infrared/i.test(label)) return -5;
    if (/\b(main|primary|principal[aă]?)\b|\b1[.,]?0?\s*[×x]\b/i.test(label)) return 8;
    if (rear.test(label) && /\bcamera2?\s*[:#-]?\s*0\b/i.test(label)) return 7;
    return (rear.test(label) ? 3 : 0) + (deviceId === current ? 1 : 0);
  }
  const main = devices.filter(camera => rank(camera) > 0).sort((a,b) => rank(b) - rank(a))[0];
  return main?.deviceId ?? current;
}

async function cameraStream(deviceId: string, android: boolean) {
  return navigator.mediaDevices.getUserMedia({
    audio: false,
    video: {
      ...(deviceId ? { deviceId: { exact: deviceId } } : { facingMode: { ideal: 'environment' } }),
      width: { ideal: 1920 },
      height: { ideal: 1080 },
      ...(android ? { frameRate: { ideal: 24 } } : {}),
    },
  });
}

type NativeDetector = {
  detect(source: ImageBitmap): Promise<{format:string;rawValue:string}[]>;
};

function nativeDetector() {
  const Detector = (window as Window & {BarcodeDetector?: new () => NativeDetector}).BarcodeDetector;
  if (!Detector) return;
  try { return new Detector(); } catch { return; }
}

export async function scanFood(
  video: HTMLVideoElement,
  frame: HTMLElement,
  signal: AbortSignal,
  onBarcode: (barcode: string) => void,
  onTorch?: (track: MediaStreamTrack) => void,
  preferredDevice = '',
  onDevices?: (devices: CameraOption[], selected: string) => void,
): Promise<void> {
  if (signal.aborted) return;
  if (!navigator.mediaDevices) throw new Error('Camera access is unavailable.');
  const android = /Android/i.test(navigator.userAgent);
  let stream = await cameraStream(preferredDevice, android).catch(error => {
    if (signal.aborted || !preferredDevice || error.name === 'NotAllowedError') throw error;
    return cameraStream('', android);
  });
  const stop = () => {
    stream.getTracks().forEach((track) => track.stop());
    if (video.srcObject === stream) video.srcObject = null;
  };
  signal.addEventListener('abort', stop, { once: true });
  try {
    if (signal.aborted) return;

    const devices = (await navigator.mediaDevices.enumerateDevices?.().catch(() => []) ?? [])
      .filter(device => device.kind === 'videoinput' && device.deviceId);
    if (signal.aborted) return;
    let track = stream.getVideoTracks()[0];
    const current = track.getSettings?.().deviceId ?? '';
    const requested = !preferredDevice && android ? primaryCamera(devices, current) : current;
    if (requested && requested !== current) {
      // Only one rear camera can be open at a time on many Samsung devices.
      stop();
      try {
        stream = await cameraStream(requested, android);
      } catch (error) {
        if (signal.aborted) return;
        if ((error as DOMException).name === 'NotAllowedError') throw error;
        stream = await cameraStream('', android);
      }
      if (signal.aborted) return;
      track = stream.getVideoTracks()[0];
    }

    video.srcObject = stream;
    await video.play();
    if (signal.aborted) return;
    const capabilities = track.getCapabilities?.() as CameraCapabilities | undefined;
    const advanced: MediaTrackConstraintSet[] = [];
    if (capabilities?.focusMode?.includes('continuous')) advanced.push({focusMode:'continuous'} as MediaTrackConstraintSet);
    if (capabilities?.zoom && capabilities.zoom.min <= 1 && capabilities.zoom.max >= 1) {
      advanced.push({zoom:1} as MediaTrackConstraintSet);
    }
    if (advanced.length) await track.applyConstraints({advanced}).catch(() => {});
    if (signal.aborted) return;
    const selected = track.getSettings?.().deviceId || requested;
    const rearDevices = devices.filter(d => !front.test(d.label) || d.deviceId === selected);
    onDevices?.(rearDevices, selected);
    if (capabilities?.torch) onTorch?.(track);
    if (signal.aborted) return;

    if (android && typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined' &&
        typeof createImageBitmap === 'function') {
      const code = await scanInWorker(video, frame, signal).catch(() => undefined);
      if (code) {
        stop();
        onBarcode(code);
      }
      if (code || signal.aborted) return;
    }

    const [
      { BrowserMultiFormatReader },
      { BarcodeFormat, DecodeHintType, NotFoundException, ChecksumException, FormatException },
    ] = await Promise.all([import('@zxing/browser'), import('@zxing/library')]);
    if (signal.aborted) return;

    const formats = [
      BarcodeFormat.EAN_13,
      BarcodeFormat.EAN_8,
      BarcodeFormat.UPC_A,
      BarcodeFormat.UPC_E,
      BarcodeFormat.ITF,
      BarcodeFormat.CODE_128,
      BarcodeFormat.QR_CODE,
      BarcodeFormat.DATA_MATRIX,
    ];
    const reader = new BrowserMultiFormatReader(
      new Map<HintType, unknown>([
        [DecodeHintType.POSSIBLE_FORMATS, formats],
        [DecodeHintType.TRY_HARDER, true],
      ]),
    );
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('Barcode scanning is unavailable.');

    while (!signal.aborted) {
      if (document.hidden) {
        await waitForVisibility(signal);
        continue;
      }
      const crop = scannerCrop(video, frame);
      if (crop && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
        const scale = Math.min(1, (android ? 720 : 960) / crop.width);
        const width = Math.max(1, Math.round(crop.width * scale));
        const height = Math.max(1, Math.round(crop.height * scale));
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
        }
        context.drawImage(video, crop.x, crop.y, crop.width, crop.height, 0, 0, width, height);
        try {
          const result = reader.decodeFromCanvas(canvas);
          const text = result.getText();
          const code = result.getBarcodeFormat() === BarcodeFormat.UPC_E ? expandUpce(text) : extractFoodCode(text);
          if (code && barcodePattern.test(code)) {
            stop();
            onBarcode(code);
            return;
          }
        } catch (error) {
          if (
            !(
              error instanceof NotFoundException ||
              error instanceof ChecksumException ||
              error instanceof FormatException
            )
          )
            throw error;
        }
      }
      await new Promise((resolve) => setTimeout(resolve, android ? 240 : 160));
    }
  } finally {
    signal.removeEventListener('abort', stop);
    stop();
  }
}

// Do not decode video frames when the page is in the background.
function waitForVisibility(signal: AbortSignal) {
  return new Promise<void>(resolve => {
    const resume = () => {
      document.removeEventListener('visibilitychange', resume);
      signal.removeEventListener('abort', resume);
      resolve();
    };
    document.addEventListener('visibilitychange', resume);
    signal.addEventListener('abort', resume);
    if (!document.hidden || signal.aborted) resume();
  });
}

async function scanInWorker(video: HTMLVideoElement, frame: HTMLElement, signal: AbortSignal) {
  const worker = new Worker(new URL('./food-scanner.worker', import.meta.url), { type: 'module' });
  let cancelFrame: (() => void) | undefined;
  let rejectFrame: ((error: ErrorEvent) => void) | undefined;
  let workerError: ErrorEvent | undefined;
  worker.onerror = (error) => {
    workerError = error;
    rejectFrame?.(error);
  };
  const cancel = () => {
    worker.terminate();
    cancelFrame?.();
  };
  signal.addEventListener('abort', cancel, { once: true });
  try {
    let detector = nativeDetector();
    let frameIndex = 0;
    while (!signal.aborted) {
      if (document.hidden) {
        await waitForVisibility(signal);
        continue;
      }
      if (workerError) throw workerError;
      const crop = scannerCrop(video, frame);
      if (crop && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
        const bitmap = await createImageBitmap(
          video, Math.floor(crop.x), Math.floor(crop.y), Math.ceil(crop.width), Math.ceil(crop.height),
        );
        // Try the native decoder on the same guided crop, not another
        // package outside the frame. ZXing still runs when no code is found.
        if (detector && !signal.aborted && frameIndex++ % 3 === 0) {
          try {
            for (const result of await detector.detect(bitmap)) {
              const code = result.format === 'upc_e' ? expandUpce(result.rawValue) : extractFoodCode(result.rawValue);
              if (code && barcodePattern.test(code)) {
                bitmap.close();
                return signal.aborted ? undefined : code;
              }
            }
          } catch { detector = undefined; }
        }
        if (signal.aborted || workerError) {
          bitmap.close();
          if (workerError) throw workerError;
          return;
        }
        const code = await new Promise<string | undefined>((resolve, reject) => {
          cancelFrame = () => resolve(undefined);
          rejectFrame = reject;
          worker.onmessage = ({ data }) => {
            if (data.failed) reject(new Error('Barcode decoding failed.'));
            else resolve(data.upce ? expandUpce(data.text) : extractFoodCode(data.text));
          };
          try {
            worker.postMessage(bitmap, [bitmap]);
          } catch (error) {
            bitmap.close();
            reject(error);
          }
        });
        cancelFrame = undefined;
        rejectFrame = undefined;
        if (code && barcodePattern.test(code)) return code;
      }
      await new Promise((resolve) => setTimeout(resolve, 220));
    }
    return undefined;
  } finally {
    signal.removeEventListener('abort', cancel);
    cancel();
  }
}

export function expandUpce(code: string): string {
  if (!/^\d{8}$/.test(code)) return code;
  const [system, first, second, third, fourth, fifth, type, check] = code;
  if (type <= '2') return `${system}${first}${second}${type}0000${third}${fourth}${fifth}${check}`;
  if (type === '3') return `${system}${first}${second}${third}00000${fourth}${fifth}${check}`;
  if (type === '4') return `${system}${first}${second}${third}${fourth}00000${fifth}${check}`;
  return `${system}${first}${second}${third}${fourth}${fifth}0000${type}${check}`;
}

// Accept the GTIN only, never follow a link or forward batch and serial data.
export function extractFoodCode(text?: string): string | undefined {
  if (!text || text.length > 2048) return;
  if (barcodePattern.test(text)) return text;
  const link = /^https?:\/\/[^/?#\s]+(?:\/[^/?#\s]+)*\/01\/(\d{14})(?=[/?#]|$)/i;
  const element = /^(?:\](?:C1|d2|Q3)|\x1d)?(?:01|\(01\))(\d{14})/;
  const gtin = (link.exec(text) ?? element.exec(text))?.[1];
  if (!gtin) return;
  const sum = Array.from(gtin).reduce((n, digit, i) => n + Number(digit) * (i % 2 ? 1 : 3), 0);
  return sum % 10 === 0 ? gtin : undefined;
}
