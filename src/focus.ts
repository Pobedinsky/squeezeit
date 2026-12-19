// Focus areas (region-of-interest compression).
//
// Browser encoders take one quality setting for the whole image, so instead of a per-region quality
// map we SMOOTH the areas marked as less important. Smooth areas cost an encoder very few bytes, so
// the important areas get more of the budget, and with a size target the quality search lands higher.

import { canvasContext } from './pixels.js';
import type { FocusMask } from './types.js';

/** How much unimportant areas are shrunk before being blown back up (= how blurry they get). */
const SMOOTH_FACTOR = { 1: 3, 2: 6, 3: 12 } as const;

/** True when the mask marks at least a little of the image. */
export function hasContent(mask: FocusMask | undefined): mask is FocusMask {
  if (!mask) return false;
  if (mask.data.length !== mask.width * mask.height) {
    throw new RangeError('focus.data must have exactly width × height values (one byte per pixel).');
  }
  for (let i = 0; i < mask.data.length; i++) if (mask.data[i] > 8) return true;
  return false;
}

/** The mask scaled to w × h as RGBA (channel 0 = how unimportant, 0–255). */
export function scaleMask(mask: FocusMask, w: number, h: number): Uint8ClampedArray {
  const small = new OffscreenCanvas(mask.width, mask.height);
  const px = new ImageData(mask.width, mask.height);
  for (let i = 0; i < mask.data.length; i++) {
    const v = mask.data[i];
    px.data[i * 4] = v;
    px.data[i * 4 + 1] = v;
    px.data[i * 4 + 2] = v;
    px.data[i * 4 + 3] = 255;
  }
  canvasContext(small).putImageData(px, 0, 0);
  const ctx = canvasContext(new OffscreenCanvas(w, h), true);
  ctx.drawImage(small, 0, 0, w, h);
  return ctx.getImageData(0, 0, w, h).data;
}

function smoothed(img: ImageData, factor: number): Uint8ClampedArray {
  const { width: w, height: h } = img;
  const src = new OffscreenCanvas(w, h);
  canvasContext(src).putImageData(img, 0, 0);
  const small = new OffscreenCanvas(Math.max(1, Math.round(w / factor)), Math.max(1, Math.round(h / factor)));
  canvasContext(small).drawImage(src, 0, 0, small.width, small.height);
  const ctx = canvasContext(new OffscreenCanvas(w, h), true);
  ctx.drawImage(small, 0, 0, w, h);
  return ctx.getImageData(0, 0, w, h).data;
}

/** Blends a smoothed copy into the unimportant areas. Returns the new image and the scaled mask. */
export function applyFocus(img: ImageData, mask: FocusMask): { img: ImageData; mask: Uint8ClampedArray } {
  const { width: w, height: h, data: o } = img;
  const m = scaleMask(mask, w, h);
  const b = smoothed(img, SMOOTH_FACTOR[mask.strength ?? 2]);
  const out = new Uint8ClampedArray(o.length);
  for (let i = 0; i < o.length; i += 4) {
    const a = m[i] / 255;
    out[i] = o[i] + (b[i] - o[i]) * a;
    out[i + 1] = o[i + 1] + (b[i + 1] - o[i + 1]) * a;
    out[i + 2] = o[i + 2] + (b[i + 2] - o[i + 2]) * a;
    out[i + 3] = o[i + 3];
  }
  return { img: new ImageData(out, w, h), mask: m };
}
