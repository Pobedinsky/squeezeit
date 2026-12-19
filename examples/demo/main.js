import { compressImage } from '../../src/index.ts';

const $ = (id) => document.getElementById(id);

async function run() {
  const file = $('file').files[0];
  if (!file) return;
  $('out').textContent = 'Working…';
  const t0 = performance.now();
  try {
    const r = await compressImage(file, {
      format: $('format').value,
      maxBytes: Number($('kb').value) * 1000,
      onProgress: (stage) => ($('out').textContent = `Working… ${stage}`),
    });
    $('out').textContent = JSON.stringify(
      {
        input: `${(file.size / 1000).toFixed(1)} KB`,
        output: `${(r.blob.size / 1000).toFixed(1)} KB`,
        format: r.mimeType,
        size: `${r.width}×${r.height}`,
        quality: r.quality,
        ssim: r.ssim && Number(r.ssim.toFixed(4)),
        psnr: r.psnr && Number(r.psnr.toFixed(2)),
        keptOriginal: r.keptOriginal,
        time: `${Math.round(performance.now() - t0)} ms`,
      },
      null,
      2,
    );
    $('preview').src = URL.createObjectURL(r.blob);
  } catch (err) {
    $('out').textContent = `Error: ${err.message}`;
  }
}

for (const id of ['file', 'format', 'kb']) $(id).addEventListener('change', run);
