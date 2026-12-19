// squeezeit: compress images in the browser to an exact size, with quality scores.
// https://squeezeit.app

import { EXTENSION, MIME, getEncoder, type Encoder } from './encoders.js';
import { applyFocus, hasContent } from './focus.js';
import { psnr, ssim } from './metrics.js';
import { decodeOutput, openImage, rasterize } from './pixels.js';
import {
  SqueezeError,
  type CompressOptions,
  type CompressResult,
  type FocusMask,
  type ImageInput,
  type Stage,
} from './types.js';

export { preloadEncoder } from './encoders.js';
export { psnr, ssim } from './metrics.js';
export * from './types.js';

interface Rendered {
  /** What gets encoded (with focus smoothing, if any). */
  img: ImageData;
  /** The untouched pixels: the reference for the quality check. */
  orig: ImageData;
  /** The focus mask at this size, if any. */
  mask: Uint8ClampedArray | null;
}
interface Encoded extends Rendered {
  buf: ArrayBuffer;
  q: number;
}

const MIN_Q = 5;
const MAX_Q = 96;

function checkAbort(signal?: AbortSignal) {
  if (signal?.aborted) throw new SqueezeError('ABORTED', 'Compression was cancelled.');
}

/** Highest quality that fits under `target` bytes; shrinks the image if even the lowest quality is too big. */
async function fitTarget(
  render: (w: number, h: number) => Rendered,
  w0: number,
  h0: number,
  encode: Encoder,
  target: number,
  progress: (s: Stage) => void,
  signal?: AbortSignal,
): Promise<Encoded> {
  let scale = 1;
  for (let attempt = 0; attempt < 8; attempt++) {
    progress(attempt === 0 ? 'searching' : 'resizing');
    const r = render(Math.max(1, Math.round(w0 * scale)), Math.max(1, Math.round(h0 * scale)));

    let lo = MIN_Q;
    const loBuf = await encode(r.img, lo);
    checkAbort(signal);
    if (loBuf.byteLength > target) {
      // File size scales roughly with pixel count: shrink both sides by ~sqrt(target / size).
      scale *= Math.min(0.9, Math.max(0.3, Math.sqrt(target / loBuf.byteLength) * 0.95));
      continue;
    }

    // Binary search: `lo` always fits, `hi` is the upper bound still to test.
    let best: Encoded = { ...r, buf: loBuf, q: lo };
    let hi = MAX_Q;
    while (hi - lo > 2) {
      const mid = Math.round((lo + hi) / 2);
      const buf = await encode(r.img, mid);
      checkAbort(signal);
      if (buf.byteLength <= target) {
        best = { ...r, buf, q: mid };
        lo = mid;
      } else {
        hi = mid;
      }
    }
    return best;
  }
  throw new SqueezeError('TARGET_TOO_SMALL', `Could not get the image under ${target} bytes.`);
}

/** Compares the encoded result with the untouched pixels. */
async function measure(ref: ImageData, buf: ArrayBuffer, mime: string, mask: Uint8ClampedArray | null) {
  const none = { psnr: null, ssim: null, focusSsim: null };
  if (ref.width * ref.height > 16_000_000) return none; // keep memory use reasonable
  const bmp = await decodeOutput(buf, mime);
  if (!bmp) return none;
  try {
    const out = rasterize(bmp, ref.width, ref.height, false);
    return {
      psnr: psnr(ref.data, out.data),
      ssim: ssim(ref, out),
      focusSsim: mask ? ssim(ref, out, mask) : null,
    };
  } finally {
    bmp.close();
  }
}

/**
 * Compresses an image in the browser.
 *
 * @example
 * const { blob, ssim } = await compressImage(file, { format: 'webp', maxBytes: 100_000 });
 */
export async function compressImage(input: ImageInput, options: CompressOptions = {}): Promise<CompressResult> {
  const {
    format = 'webp',
    quality = 80,
    maxBytes,
    maxDimension,
    focus,
    measure: doMeasure = true,
    keepOriginalIfSmaller = true,
    jxlEffort = 4,
    avifSpeed = 6,
    onProgress,
    signal,
  } = options;
  if (!(format in MIME)) throw new TypeError(`Unknown format "${format}". Use jpeg, webp, avif or jxl.`);
  if (maxBytes !== undefined && !(maxBytes > 0)) throw new RangeError('maxBytes must be a positive number.');
  const q = Math.min(100, Math.max(1, Math.round(quality)));
  const progress = (s: Stage) => onProgress?.(s);

  checkAbort(signal);
  progress('reading');
  const bmp = await openImage(input);

  try {
    const longest = Math.max(bmp.width, bmp.height);
    const s = maxDimension && maxDimension > 0 && longest > maxDimension ? maxDimension / longest : 1;
    const w0 = Math.max(1, Math.round(bmp.width * s));
    const h0 = Math.max(1, Math.round(bmp.height * s));
    const mask: FocusMask | null = hasContent(focus) ? focus : null;
    const render = (w: number, h: number): Rendered => {
      const orig = rasterize(bmp, w, h, format === 'jpeg'); // JPEG has no transparency: use white
      if (!mask) return { img: orig, orig, mask: null };
      const f = applyFocus(orig, mask);
      return { img: f.img, orig, mask: f.mask };
    };

    progress('loading-encoder');
    const encode = await getEncoder(format, { jxlEffort, avifSpeed });
    checkAbort(signal);

    let result: Encoded;
    if (maxBytes) {
      result = await fitTarget(render, w0, h0, encode, maxBytes, progress, signal);
    } else {
      progress('compressing');
      const r = render(w0, h0);
      result = { ...r, buf: await encode(r.img, q), q };
      checkAbort(signal);
    }

    // Don't hand back a bigger file than the input, if the input already meets the request.
    if (
      keepOriginalIfSmaller &&
      input instanceof Blob &&
      input.type === MIME[format] &&
      !mask &&
      s === 1 &&
      (!maxBytes || input.size <= maxBytes) &&
      result.buf.byteLength >= input.size
    ) {
      return {
        blob: input,
        mimeType: input.type,
        extension: EXTENSION[format],
        width: bmp.width,
        height: bmp.height,
        quality: null,
        ssim: null,
        focusSsim: null,
        psnr: null,
        keptOriginal: true,
      };
    }

    let metrics = { psnr: null as number | null, ssim: null as number | null, focusSsim: null as number | null };
    if (doMeasure) {
      progress('measuring');
      metrics = await measure(result.orig, result.buf, MIME[format], result.mask);
    }

    return {
      blob: new Blob([result.buf], { type: MIME[format] }),
      mimeType: MIME[format],
      extension: EXTENSION[format],
      width: result.img.width,
      height: result.img.height,
      quality: result.q,
      ...metrics,
      keptOriginal: false,
    };
  } finally {
    bmp.close();
  }
}

/**
 * Measures how similar two images are. Sizes must match; resize one first if they don't.
 * Returns SSIM (0–1, fast 8×8-block approximation on luma) and PSNR (dB).
 */
export function compareImages(a: ImageData, b: ImageData): { ssim: number | null; psnr: number } {
  if (a.width !== b.width || a.height !== b.height) {
    throw new RangeError('compareImages needs two images of the same size.');
  }
  return { ssim: ssim(a, b), psnr: psnr(a.data, b.data) };
}
