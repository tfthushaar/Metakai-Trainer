/**
 * Logo clean-up in the owner's browser: the image never leaves their device until they choose to upload it.
 *
 * Most logos sit on one flat colour (white, black, a brand colour). That background is found from the
 * image's edges and removed with a flood fill and soft, anti-aliased edges: instant, no download.
 * Logos on a photo or a gradient go through ORMBG (github.com/schirrmacher/ormbg, Apache-2.0), run by
 * Transformers.js (github.com/huggingface/transformers.js, Apache-2.0). The model (about 44 MB) is
 * downloaded only the first time it's needed, and the browser keeps it.
 */

export type Method = 'kept' | 'colour' | 'ai';

export interface Prepared {
  blob: Blob;
  url: string;
  method: Method;
  width: number;
  height: number;
}

/** Logos show at most a few hundred pixels across; this keeps uploads small. */
const MAX_SIDE = 512;
const AI_MODEL = 'onnx-community/ormbg-ONNX';

async function decode(file: Blob): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas;
}

/** Pixels along the image's edge. */
function edgePixels(w: number, h: number): number[] {
  const out: number[] = [];
  const step = Math.max(1, Math.floor((w + h) / 400));
  for (let x = 0; x < w; x += step) out.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y += step) out.push(y * w, y * w + w - 1);
  return out;
}

const dist = (d: Uint8ClampedArray, i: number, c: [number, number, number]) => {
  const p = i * 4;
  return Math.sqrt((d[p] - c[0]) ** 2 + (d[p + 1] - c[1]) ** 2 + (d[p + 2] - c[2]) ** 2);
};

export interface Analysis {
  /** Already has a transparent background. */
  transparent: boolean;
  /** One flat colour around the edge, removable without AI. */
  flat: [number, number, number] | null;
}

export function analyse(img: ImageData): Analysis {
  const { data, width: w, height: h } = img;
  const edge = edgePixels(w, h);
  const clear = edge.filter((i) => data[i * 4 + 3] < 16).length;
  if (clear / edge.length > 0.6) return { transparent: true, flat: null };
  // The most common edge colour, in coarse buckets.
  const counts = new Map<number, { n: number; c: [number, number, number] }>();
  for (const i of edge) {
    const p = i * 4;
    const key = ((data[p] >> 4) << 8) | ((data[p + 1] >> 4) << 4) | (data[p + 2] >> 4);
    const e = counts.get(key) ?? { n: 0, c: [data[p], data[p + 1], data[p + 2]] };
    e.n++;
    counts.set(key, e);
  }
  const top = [...counts.values()].sort((a, b) => b.n - a.n)[0];
  const matching = edge.filter((i) => dist(data, i, top.c) < 40).length;
  return { transparent: false, flat: matching / edge.length > 0.85 ? top.c : null };
}

/**
 * Clears the background connected to the edges that is close to `bg`. Pixels between the two
 * thresholds fade, so anti-aliased edges stay smooth instead of jagged.
 */
export function removeFlat(img: ImageData, bg: [number, number, number], hard = 28, soft = 70): ImageData {
  const { data, width: w, height: h } = img;
  const out = new Uint8ClampedArray(data);
  const seen = new Uint8Array(w * h);
  const queue: number[] = [];
  for (const i of edgePixels(w, h)) {
    if (!seen[i] && dist(data, i, bg) < soft) {
      seen[i] = 1;
      queue.push(i);
    }
  }
  // Also seed every edge pixel, not just the sampled ones.
  for (let x = 0; x < w; x++)
    for (const i of [x, (h - 1) * w + x])
      if (!seen[i] && dist(data, i, bg) < soft) {
        seen[i] = 1;
        queue.push(i);
      }
  for (let y = 0; y < h; y++)
    for (const i of [y * w, y * w + w - 1])
      if (!seen[i] && dist(data, i, bg) < soft) {
        seen[i] = 1;
        queue.push(i);
      }
  while (queue.length) {
    const i = queue.pop()!;
    const d = dist(data, i, bg);
    const alpha = d <= hard ? 0 : Math.min(1, (d - hard) / (soft - hard));
    out[i * 4 + 3] = Math.round(out[i * 4 + 3] * alpha);
    // Only spread through clearly-background pixels, so the logo's own light parts stay.
    if (d > hard) continue;
    const x = i % w;
    const y = (i - x) / w;
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const j = ny * w + nx;
      if (!seen[j] && dist(data, j, bg) < soft) {
        seen[j] = 1;
        queue.push(j);
      }
    }
  }
  return new ImageData(out, w, h);
}

type Segmenter = (image: HTMLCanvasElement | string) => Promise<{ data: Uint8Array | Uint8ClampedArray; width: number; height: number; channels: number }[]>;
let segmenter: Promise<Segmenter> | null = null;

/** Loads ORMBG on first use (and reports download progress), then reuses it. */
function loadSegmenter(onProgress?: (fraction: number) => void): Promise<Segmenter> {
  segmenter ??= (async () => {
    const { pipeline } = await import('@huggingface/transformers');
    const webgpu = typeof navigator !== 'undefined' && 'gpu' in navigator;
    const loaded = new Map<string, { loaded: number; total: number }>();
    const run = await pipeline('background-removal', AI_MODEL, {
      dtype: 'q8',
      device: webgpu ? 'webgpu' : 'wasm',
      progress_callback: (p: { status: string; file?: string; loaded?: number; total?: number }) => {
        if (p.status !== 'progress' || !p.file || !p.total) return;
        loaded.set(p.file, { loaded: p.loaded ?? 0, total: p.total });
        const all = [...loaded.values()];
        onProgress?.(all.reduce((a, x) => a + x.loaded, 0) / all.reduce((a, x) => a + x.total, 0));
      },
    });
    return run as unknown as Segmenter;
  })().catch((e) => {
    segmenter = null;
    throw e;
  });
  return segmenter;
}

/** Background removal with the model: returns the image with its background made transparent. */
async function removeWithAi(canvas: HTMLCanvasElement, onProgress?: (fraction: number) => void): Promise<ImageData> {
  const run = await loadSegmenter(onProgress);
  const [result] = await run(canvas.toDataURL('image/png'));
  // The pipeline returns the cut-out as RGBA at the input's size.
  const { data, width, height, channels } = result;
  if (channels === 4) return new ImageData(new Uint8ClampedArray(data), width, height);
  const ctx = canvas.getContext('2d')!;
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < width * height; i++) img.data[i * 4 + 3] = data[i * channels];
  return img;
}

/** Crops away empty margins, keeping a little breathing room. */
function trim(img: ImageData): ImageData {
  const { data, width: w, height: h } = img;
  let x0 = w;
  let y0 = h;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (data[(y * w + x) * 4 + 3] > 12) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  if (x1 < 0) return img;
  const pad = Math.round(Math.max(x1 - x0, y1 - y0) * 0.04);
  x0 = Math.max(0, x0 - pad);
  y0 = Math.max(0, y0 - pad);
  x1 = Math.min(w - 1, x1 + pad);
  y1 = Math.min(h - 1, y1 + pad);
  const cw = x1 - x0 + 1;
  const ch = y1 - y0 + 1;
  const out = new Uint8ClampedArray(cw * ch * 4);
  for (let y = 0; y < ch; y++) out.set(data.subarray(((y0 + y) * w + x0) * 4, ((y0 + y) * w + x0 + cw) * 4), y * cw * 4);
  return new ImageData(out, cw, ch);
}

async function toPng(img: ImageData): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;
  canvas.getContext('2d')!.putImageData(img, 0, 0);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Couldn’t save the image.'))), 'image/png'));
}

/**
 * Prepares an uploaded logo. With `removeBackground`, a flat background goes instantly and any other
 * background goes through the model. SVGs are kept as they are.
 */
export async function prepareLogo(file: File, removeBackground: boolean, onProgress?: (fraction: number) => void): Promise<Prepared> {
  if (file.type === 'image/svg+xml' || !removeBackground) {
    const canvas = file.type === 'image/svg+xml' ? null : await decode(file);
    const blob = canvas ? await toPng(canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)) : file;
    return { blob, url: URL.createObjectURL(blob), method: 'kept', width: canvas?.width ?? 0, height: canvas?.height ?? 0 };
  }
  const canvas = await decode(file);
  const img = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
  const a = analyse(img);
  let out: ImageData;
  let method: Method;
  if (a.transparent) {
    out = img;
    method = 'kept';
  } else if (a.flat) {
    out = removeFlat(img, a.flat);
    method = 'colour';
  } else {
    out = await removeWithAi(canvas, onProgress);
    method = 'ai';
  }
  const trimmed = trim(out);
  const blob = await toPng(trimmed);
  return { blob, url: URL.createObjectURL(blob), method, width: trimmed.width, height: trimmed.height };
}
