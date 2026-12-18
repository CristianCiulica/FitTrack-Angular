/// <reference lib="webworker" />

import {
  BarcodeFormat, BinaryBitmap, DecodeHintType, HybridBinarizer,
  MultiFormatReader, NotFoundException, RGBLuminanceSource,
} from '@zxing/library';

const worker = self as unknown as DedicatedWorkerGlobalScope;
const canvas = new OffscreenCanvas(1, 1);
const context = canvas.getContext('2d', { willReadFrequently: true })!;
const reader = new MultiFormatReader();
reader.setHints(new Map<DecodeHintType, unknown>([
  [DecodeHintType.POSSIBLE_FORMATS, [
    BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A,
    BarcodeFormat.UPC_E, BarcodeFormat.ITF, BarcodeFormat.CODE_128,
    BarcodeFormat.QR_CODE, BarcodeFormat.DATA_MATRIX,
  ]],
  [DecodeHintType.TRY_HARDER, true],
]));

worker.onmessage = ({ data: frame }: MessageEvent<ImageBitmap>) => {
  try {
    const scale = Math.min(1, 720 / frame.width);
    const width = Math.max(1, Math.round(frame.width * scale));
    const height = Math.max(1, Math.round(frame.height * scale));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    context.drawImage(frame, 0, 0, width, height);
    const pixels = context.getImageData(0, 0, width, height).data;
    const gray = new Uint8ClampedArray(width * height);
    for (let i = 0, offset = 0; i < gray.length; i++, offset += 4) {
      gray[i] = (pixels[offset] + 2 * pixels[offset + 1] + pixels[offset + 2]) / 4;
    }
    const bitmap = new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(gray, width, height)));
    const result = reader.decodeWithState(bitmap);
    worker.postMessage({ text: result.getText(), upce: result.getBarcodeFormat() === BarcodeFormat.UPC_E });
  } catch (error) {
    worker.postMessage(error instanceof NotFoundException ? {} : { failed: true });
  } finally {
    frame.close();
  }
};
