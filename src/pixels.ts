import { SqueezeError, type ImageInput } from './types.js';

function context(canvas: OffscreenCanvas, read = false): OffscreenCanvasRenderingContext2D {
  const ctx = canvas.getContext('2d', { willReadFrequently: read });
  if (!ctx) throw new SqueezeError('NO_CANVAS', 'OffscreenCanvas 2D is not available in this environment.');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  return ctx;
}
export { context as canvasContext };

const isJxl = (blob: Blob) => blob.type === 'image/jxl' || /\.jxl$/i.test((blob as File).name ?? '');

/** JPEG XL only opens natively in recent browsers (Chrome 155+, Firefox 158+, Safari); fall back to WASM. */
async function decodeJxl(buf: ArrayBuffer): Promise<ImageBitmap> {
  const { decode } = await import('@jsquash/jxl');
  return createImageBitmap(await decode(buf));
}

/** Opens any supported input as an ImageBitmap. The caller closes it. */
export async function openImage(input: ImageInput): Promise<ImageBitmap> {
  if (typeof ImageBitmap !== 'undefined' && input instanceof ImageBitmap) {
    // Copy it, so closing ours never closes the caller's bitmap.
    return createImageBitmap(input);
  }
  try {
    return await createImageBitmap(input as Blob | ImageData);
  } catch {
    if (input instanceof Blob && isJxl(input)) return decodeJxl(await input.arrayBuffer());
    throw new SqueezeError('UNREADABLE_INPUT', "This browser can't read this image format.");
  }
}

/** Decodes an encoded image for measuring. Returns null if this browser can't decode it. */
export async function decodeOutput(buf: ArrayBuffer, mime: string): Promise<ImageBitmap | null> {
  try {
    return await createImageBitmap(new Blob([buf], { type: mime }));
  } catch {
    if (mime === 'image/jxl') return decodeJxl(buf).catch(() => null);
    return null;
  }
}

/** Draws a bitmap at the given size and reads its pixels. `opaque` puts transparency on white. */
export function rasterize(src: ImageBitmap, width: number, height: number, opaque: boolean): ImageData {
  const ctx = context(new OffscreenCanvas(width, height), true);
  if (opaque) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
  }
  ctx.drawImage(src, 0, 0, width, height);
  return ctx.getImageData(0, 0, width, height);
}
