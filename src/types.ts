export type ImageFormat = 'jpeg' | 'webp' | 'avif' | 'jxl';

/** Anything the library can read pixels from. */
export type ImageInput = Blob | ImageBitmap | ImageData;

export type Stage = 'reading' | 'loading-encoder' | 'compressing' | 'searching' | 'resizing' | 'measuring';

/**
 * Marks which parts of the image matter less. Those parts are smoothed before encoding, so the
 * important parts get more of the byte budget.
 */
export interface FocusMask {
  /** One value per mask pixel: 0 = important (keep sharp), 255 = unimportant (smooth fully). */
  data: Uint8Array | Uint8ClampedArray;
  /** Mask size. It can be smaller than the image (e.g. 256 px); it is scaled up smoothly. */
  width: number;
  height: number;
  /** How strongly unimportant areas are smoothed: 1 = light, 2 = medium (default), 3 = strong. */
  strength?: 1 | 2 | 3;
}

export interface CompressOptions {
  /** Output format. Default: 'webp'. */
  format?: ImageFormat;
  /** Encoder quality, 1–100. Ignored when `maxBytes` is set. Default: 80. */
  quality?: number;
  /**
   * Largest allowed file size in bytes. The library searches for the highest quality that fits,
   * and shrinks the image if even the lowest quality is too big.
   */
  maxBytes?: number;
  /** Longest side of the output in pixels. The image is only ever made smaller, never larger. */
  maxDimension?: number;
  /** Parts of the image that matter less. See {@link FocusMask}. */
  focus?: FocusMask;
  /** Compute SSIM and PSNR against the original. Costs one decode. Default: true. */
  measure?: boolean;
  /**
   * If the input is a file that already has the requested format, already fits `maxBytes` and
   * isn't resized, return it untouched when compressing wouldn't make it smaller. Default: true.
   */
  keepOriginalIfSmaller?: boolean;
  /** JPEG XL encoder effort, 1–9. Higher is smaller but slower. Default: 4. */
  jxlEffort?: number;
  /** AVIF encoder speed, 0–10. Lower is smaller but slower. Default: 6. */
  avifSpeed?: number;
  /** Called as the work moves through its stages. */
  onProgress?: (stage: Stage) => void;
  /** Cancels the work between encoding steps. */
  signal?: AbortSignal;
}

export interface CompressResult {
  /** The compressed image. */
  blob: Blob;
  mimeType: string;
  /** Suggested file extension, without the dot. */
  extension: string;
  width: number;
  height: number;
  /** The encoder quality that was used, or null if the original was kept. */
  quality: number | null;
  /**
   * Structural similarity to the original, 0–1 (1 = identical). A fast approximation of standard
   * SSIM (luma, 8×8 blocks). Null if not measured or if the browser can't decode the output.
   */
  ssim: number | null;
  /** SSIM of the important areas only, when a focus mask was used. */
  focusSsim: number | null;
  /** Peak signal-to-noise ratio in dB (Infinity = identical). */
  psnr: number | null;
  /** True when the original file was returned because compressing wouldn't help. */
  keptOriginal: boolean;
}

export type SqueezeErrorCode = 'TARGET_TOO_SMALL' | 'UNREADABLE_INPUT' | 'NO_CANVAS' | 'ABORTED';

export class SqueezeError extends Error {
  constructor(
    public readonly code: SqueezeErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'SqueezeError';
  }
}
