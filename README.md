# squeezeit

**Compress images in the browser to an exact file size, and know how good the result looks.**

```js
import { compressImage } from 'squeezeit';

const result = await compressImage(file, { format: 'webp', maxBytes: 100_000 });

result.blob;     // the compressed image, under 100 KB
result.quality;  // 74: the highest quality that fit
result.ssim;     // 0.987: how similar it looks to the original (1 = identical)
```

Everything runs on the user's device with WebAssembly encoders. No uploads, no server, no API key.

This is the engine behind **[SqueezeIt](https://squeezeit.app)**, a free, private image and video compressor. Try it there to see what the library does.

## Why another image compression library?

| | squeezeit | `canvas.toBlob`-based compressors |
|---|---|---|
| Hit an exact size ("under 100 KB") | ✅ binary search on quality, then resizes only if needed | ❌ or approximate |
| Formats | JPEG, WebP, AVIF, JPEG XL | usually JPEG (and maybe WebP) via `canvas.toBlob` |
| Quality score of the result | ✅ SSIM + PSNR | ❌ |
| Keep important parts sharper | ✅ focus masks | ❌ |
| Never returns a bigger file than the input | ✅ | varies |

## Install

```bash
npm install squeezeit
```

## Usage

### Fixed quality

```js
const { blob } = await compressImage(file, { format: 'avif', quality: 60 });
```

### Target size

```js
const { blob, width, height } = await compressImage(file, {
  format: 'jpeg',
  maxBytes: 500_000, // 500 KB (1 KB = 1000 bytes)
  maxDimension: 2560,
});
```

The library looks for the highest quality that fits. If even the lowest quality is too big, it shrinks the image step by step until it fits.

### Focus areas

Mark the parts that matter **less** (background, sky). They're smoothed before encoding, so faces and text keep more detail at the same size.

```js
const result = await compressImage(file, {
  format: 'webp',
  maxBytes: 100_000,
  focus: {
    data: mask,   // Uint8Array, one value per pixel: 0 = important, 255 = unimportant
    width: 256,   // the mask can be smaller than the image; it's scaled up smoothly
    height: 192,
    strength: 2,  // 1 = light, 2 = medium, 3 = strong
  },
});

result.focusSsim; // similarity of the important areas only
```

### Progress and cancelling

```js
const controller = new AbortController();

const result = await compressImage(file, {
  maxBytes: 200_000,
  onProgress: (stage) => console.log(stage), // 'reading' | 'loading-encoder' | 'searching' | ...
  signal: controller.signal,
});

// controller.abort() → rejects with SqueezeError { code: 'ABORTED' }
```

### Run it in a Web Worker (recommended)

Encoding is CPU-heavy. In a worker, your page stays responsive:

```js
// compress.worker.js
import { compressImage } from 'squeezeit';

self.onmessage = async ({ data: { file, options } }) => {
  try {
    self.postMessage({ ok: true, result: await compressImage(file, options) });
  } catch (err) {
    self.postMessage({ ok: false, error: String(err) });
  }
};
```

```js
// main.js
const worker = new Worker(new URL('./compress.worker.js', import.meta.url), { type: 'module' });
worker.postMessage({ file, options: { format: 'webp', maxBytes: 100_000 } });
worker.onmessage = ({ data }) => { /* data.result.blob */ };
```

(`onProgress` and `signal` can't be sent to a worker; send messages instead.)

## Options

| Option | Default | |
|---|---|---|
| `format` | `'webp'` | `'jpeg'`, `'webp'`, `'avif'` or `'jxl'` |
| `quality` | `80` | 1–100. Ignored when `maxBytes` is set |
| `maxBytes` | none | Largest allowed size in bytes |
| `maxDimension` | none | Longest side in pixels. Only ever shrinks |
| `focus` | none | A focus mask (see above) |
| `measure` | `true` | Compute SSIM/PSNR. Costs one extra decode |
| `keepOriginalIfSmaller` | `true` | Return the input file untouched if compressing wouldn't make it smaller |
| `jxlEffort` | `4` | JPEG XL effort 1–9 (higher = smaller, slower) |
| `avifSpeed` | `6` | AVIF speed 0–10 (lower = smaller, slower) |
| `onProgress` | none | `(stage) => void` |
| `signal` | none | An `AbortSignal` |

Input can be a `File`/`Blob`, an `ImageBitmap` or `ImageData`.

## Result

| Field | |
|---|---|
| `blob` | The compressed image |
| `mimeType`, `extension` | e.g. `'image/webp'`, `'webp'` |
| `width`, `height` | Output size in pixels |
| `quality` | Encoder quality used (`null` if the original was kept) |
| `ssim` | Similarity to the original, 0–1. Around 0.98 and up usually looks identical |
| `focusSsim` | SSIM of the important areas, when a focus mask was used |
| `psnr` | Peak signal-to-noise ratio in dB |
| `keptOriginal` | `true` if the input was returned unchanged |

`ssim` is a fast approximation of standard SSIM (luma, 8×8 blocks). It's good for comparing settings, but not identical to reference implementations. It's `null` if the browser can't decode the output format (e.g. AVIF on a very old browser).

### Other exports

- `preloadEncoder(format)`: start downloading an encoder early, e.g. when the user picks a format.
- `compareImages(a, b)`: SSIM and PSNR for two `ImageData` of the same size.
- `SqueezeError`: errors have a `code`: `TARGET_TOO_SMALL`, `UNREADABLE_INPUT`, `NO_CANVAS` or `ABORTED`.

## Bundler notes

The encoders are WebAssembly modules from [jSquash](https://github.com/jamsinclair/jSquash), loaded only when a format is first used.

**Vite:** exclude them from dependency pre-bundling:

```js
// vite.config.js
export default {
  optimizeDeps: { exclude: ['@jsquash/jpeg', '@jsquash/webp', '@jsquash/avif', '@jsquash/jxl'] },
  worker: { format: 'es' },
};
```

**Webpack 5 / Next.js:** WebAssembly assets usually work out of the box; if not, see jSquash's bundler notes.

## Browser support

Any modern browser with `OffscreenCanvas` and `createImageBitmap`: Chrome/Edge 69+, Firefox 105+, Safari 16.4+. Works on the main thread and in Web Workers.

Node.js isn't supported yet, because it has no `OffscreenCanvas`.

**Reading** JPEG XL files works everywhere (a WASM decoder is used when the browser can't open them). **Displaying** a `.jxl` result needs Chrome 155+, Firefox 158+ or Safari.

## Licence

MIT © Artur Putyato. Made for [SqueezeIt](https://squeezeit.app).

## Development

```bash
npm install
npm run demo    # opens a small test page (examples/demo)
npm run build   # compiles to dist/
```
