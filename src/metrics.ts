// Image quality metrics. Both functions compare two same-sized RGBA images.

/** Peak signal-to-noise ratio over RGB, in dB (Infinity = identical). */
export function psnr(a: Uint8ClampedArray, b: Uint8ClampedArray): number {
  let se = 0;
  let n = 0;
  for (let i = 0; i < a.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      const d = a[i + c] - b[i + c];
      se += d * d;
    }
    n += 3;
  }
  const mse = se / n;
  return mse === 0 ? Infinity : 10 * Math.log10((255 * 255) / mse);
}

/**
 * Mean SSIM on luma over non-overlapping 8×8 blocks — a fast approximation of standard SSIM.
 * With `unimportant` (RGBA, channel 0 = 0..255 how unimportant), blocks are weighted by importance,
 * which gives the SSIM of the focus areas only.
 */
export function ssim(a: ImageData, b: ImageData, unimportant?: Uint8ClampedArray): number | null {
  const { width: w, height: h } = a;
  const B = 8;
  const N = B * B;
  const C1 = (0.01 * 255) ** 2;
  const C2 = (0.03 * 255) ** 2;
  const da = a.data;
  const db = b.data;
  let total = 0;
  let count = 0;
  for (let y = 0; y + B <= h; y += B) {
    for (let x = 0; x + B <= w; x += B) {
      let sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0;
      for (let j = 0; j < B; j++) {
        let idx = ((y + j) * w + x) * 4;
        for (let i = 0; i < B; i++, idx += 4) {
          const la = 0.299 * da[idx] + 0.587 * da[idx + 1] + 0.114 * da[idx + 2];
          const lb = 0.299 * db[idx] + 0.587 * db[idx + 1] + 0.114 * db[idx + 2];
          sa += la;
          sb += lb;
          saa += la * la;
          sbb += lb * lb;
          sab += la * lb;
        }
      }
      const ma = sa / N;
      const mb = sb / N;
      const va = saa / N - ma * ma;
      const vb = sbb / N - mb * mb;
      const cov = sab / N - ma * mb;
      const weight = unimportant ? 1 - unimportant[((y + 4) * w + x + 4) * 4] / 255 : 1;
      total += weight * (((2 * ma * mb + C1) * (2 * cov + C2)) / ((ma * ma + mb * mb + C1) * (va + vb + C2)));
      count += weight;
    }
  }
  return count > 0.5 ? total / count : null;
}
