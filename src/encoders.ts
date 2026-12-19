import type { ImageFormat } from './types.js';

export type Encoder = (img: ImageData, quality: number) => Promise<ArrayBuffer>;

export const MIME: Record<ImageFormat, string> = {
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  avif: 'image/avif',
  jxl: 'image/jxl',
};
export const EXTENSION: Record<ImageFormat, string> = { jpeg: 'jpg', webp: 'webp', avif: 'avif', jxl: 'jxl' };

export interface EncoderSettings {
  jxlEffort: number;
  avifSpeed: number;
}

// The WebAssembly encoders are imported on first use, so an app only downloads the formats it uses.
const modules = new Map<ImageFormat, Promise<(img: ImageData, opts: Record<string, number>) => Promise<ArrayBuffer>>>();

function loadModule(format: ImageFormat) {
  let p = modules.get(format);
  if (!p) {
    p = (async () => {
      switch (format) {
        case 'jpeg':
          return (await import('@jsquash/jpeg')).encode as never;
        case 'webp':
          return (await import('@jsquash/webp')).encode as never;
        case 'avif':
          return (await import('@jsquash/avif')).encode as never;
        case 'jxl':
          return (await import('@jsquash/jxl')).encode as never;
      }
    })();
    modules.set(format, p);
    p.catch(() => modules.delete(format));
  }
  return p;
}

export async function getEncoder(format: ImageFormat, settings: EncoderSettings): Promise<Encoder> {
  const encode = await loadModule(format);
  switch (format) {
    case 'jxl':
      return (img, q) => encode(img, { quality: q, effort: settings.jxlEffort });
    case 'avif':
      // Newer @jsquash/avif versions take `quality`, older ones `cqLevel` (0 = best, 63 = worst).
      // Passing both keeps it working across versions; unknown keys are ignored.
      return (img, q) =>
        encode(img, { quality: q, cqLevel: Math.round(63 - (q * 63) / 100), speed: settings.avifSpeed });
    default:
      return (img, q) => encode(img, { quality: q });
  }
}

/** Starts downloading an encoder ahead of time, e.g. when the user picks a format. */
export function preloadEncoder(format: ImageFormat): Promise<void> {
  return loadModule(format).then(() => undefined);
}
