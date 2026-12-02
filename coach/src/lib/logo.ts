/**
 * Logo clean-up in the owner's browser: the image never leaves their device until they choose to upload it.
 *
 * Most logos sit on one flat colour (white, black, a brand colour) or a smooth gradient. That background is
 * read from the image's edges and removed with a flood fill from the edges, with soft, anti-aliased edges:
 * instant and no download. Background showing through letters goes too; the logo's own colours stay.
 * Logos on a photo go through ORMBG (github.com/schirrmacher/ormbg, Apache-2.0), run by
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

/** Raw RGBA pixels. ImageData is one; plain buffers keep the logic testable away from a browser. */
export interface Pixels {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

type Rgb = [number, number, number];

/** The background's colour at each pixel: one flat colour, or a smooth gradient. */
export type Backdrop = (x: number, y: number) => Rgb;

/** Pixels along the image's edge. */
function edgePixels(w: number, h: number): number[] {
  const out: number[] = [];
  const step = Math.max(1, Math.floor((w + h) / 400));
  for (let x = 0; x < w; x += step) out.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y += step) out.push(y * w, y * w + w - 1);
  return out;
}

const dist = (d: Uint8ClampedArray, i: number, c: Rgb) => {
  const p = i * 4;
  return Math.sqrt((d[p] - c[0]) ** 2 + (d[p + 1] - c[1]) ** 2 + (d[p + 2] - c[2]) ** 2);
};

/** How close the edge has to stay to the background it's read as, and for how much of the edge. */
const EDGE_MATCH = 40;
const EDGE_SHARE = 0.85;

/** Solves a small linear system (Gaussian elimination with partial pivoting); null when it's singular. */
function solve(m: number[][], b: number[]): number[] | null {
  const n = b.length;
  const a = m.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let pivot = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(a[r][c]) > Math.abs(a[pivot][c])) pivot = r;
    if (Math.abs(a[pivot][c]) < 1e-9) return null;
    [a[c], a[pivot]] = [a[pivot], a[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = a[r][c] / a[c][c];
      for (let k = c; k <= n; k++) a[r][k] -= f * a[c][k];
    }
  }
  return a.map((row, i) => row[n] / row[i]);
}

/** A quadratic surface in x and y: covers straight, two-way and radial-looking gradients. */
const terms = (u: number, v: number) => [1, u, v, u * v, u * u, v * v];

/**
 * Fits a smooth colour surface to the edge, per channel, by least squares. The second pass leaves out
 * edge pixels that don't fit the first (where the logo itself touches the edge).
 */
function fitGradient(data: Uint8ClampedArray, w: number, h: number, edge: number[]): Backdrop | null {
  let use = edge;
  let model: Backdrop | null = null;
  const size = terms(0, 0).length;
  for (let pass = 0; pass < 2; pass++) {
    const ata = Array.from({ length: size }, () => new Array<number>(size).fill(0));
    const atb = Array.from({ length: 3 }, () => new Array<number>(size).fill(0));
    for (const i of use) {
      const x = i % w;
      const t = terms(x / w, Math.floor(i / w) / h);
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) ata[r][c] += t[r] * t[c];
        for (let k = 0; k < 3; k++) atb[k][r] += t[r] * data[i * 4 + k];
      }
    }
    const coef = atb.map((b) => solve(ata, b));
    if (coef.some((c) => !c)) return null;
    const fitted = coef as number[][];
    const m: Backdrop = (x, y) => {
      const t = terms(x / w, y / h);
      return fitted.map((c) => c.reduce((sum, ci, j) => sum + ci * t[j], 0)) as Rgb;
    };
    model = m;
    use = edge.filter((i) => dist(data, i, m(i % w, Math.floor(i / w))) < EDGE_MATCH);
    if (use.length < size * 4) return null;
  }
  return model;
}

export interface Analysis {
  /** Already has a transparent background. */
  transparent: boolean;
  /** A flat or smoothly shaded background around the edge, removable without AI. */
  backdrop: Backdrop | null;
}

export function analyse(img: Pixels): Analysis {
  const { data, width: w, height: h } = img;
  const edge = edgePixels(w, h);
  const clear = edge.filter((i) => data[i * 4 + 3] < 16).length;
  if (clear / edge.length > 0.6) return { transparent: true, backdrop: null };
  const share = (bg: Backdrop) => edge.filter((i) => dist(data, i, bg(i % w, Math.floor(i / w))) < EDGE_MATCH).length / edge.length;
  // The most common edge colour, in coarse buckets.
  const counts = new Map<number, { n: number; c: Rgb }>();
  for (const i of edge) {
    const p = i * 4;
    const key = ((data[p] >> 4) << 8) | ((data[p + 1] >> 4) << 4) | (data[p + 2] >> 4);
    const e = counts.get(key) ?? { n: 0, c: [data[p], data[p + 1], data[p + 2]] };
    e.n++;
    counts.set(key, e);
  }
  const top = [...counts.values()].sort((a, b) => b.n - a.n)[0];
  const flat: Backdrop = () => top.c;
  if (share(flat) > EDGE_SHARE) return { transparent: false, backdrop: flat };
  const gradient = fitGradient(data, w, h, edge);
  return { transparent: false, backdrop: gradient && share(gradient) > EDGE_SHARE ? gradient : null };
}

/**
 * Clears the background: every pixel that matches the backdrop where it sits, starting from the edges
 * and also where it shows through the logo (inside an O, between a badge's parts). Pixels between the
 * two thresholds fade, so anti-aliased edges stay smooth instead of jagged. Parts of the logo in their
 * own colours stay, and so do specks too small to be background.
 */
export function removeBackdrop(img: Pixels, backdrop: Backdrop, hard = 28, soft = 70): Pixels {
  const { data, width: w, height: h } = img;
  const away = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) away[i] = dist(data, i, backdrop(i % w, Math.floor(i / w)));
  const out = new Uint8ClampedArray(data);
  const seen = new Uint8Array(w * h);

  /** Floods out from the seeds through clear background; returns what it reached, soft rim included. */
  const flood = (seeds: number[]) => {
    const reached: number[] = [];
    const queue: number[] = [];
    for (const i of seeds)
      if (!seen[i] && away[i] < soft) {
        seen[i] = 1;
        queue.push(i);
      }
    while (queue.length) {
      const i = queue.pop()!;
      reached.push(i);
      // Only spread through clearly-background pixels, so the logo's own light parts stay.
      if (away[i] > hard) continue;
      const x = i % w;
      const y = (i - x) / w;
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (!seen[j] && away[j] < soft) {
          seen[j] = 1;
          queue.push(j);
        }
      }
    }
    return reached;
  };
  const clear = (pixels: number[]) => {
    for (const i of pixels) {
      const alpha = away[i] <= hard ? 0 : Math.min(1, (away[i] - hard) / (soft - hard));
      out[i * 4 + 3] = Math.round(out[i * 4 + 3] * alpha);
    }
  };

  const border: number[] = [];
  for (let x = 0; x < w; x++) border.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) border.push(y * w, y * w + w - 1);
  clear(flood(border));

  // Background showing through the logo. A few stray pixels are part of the artwork, not a hole.
  const minHole = Math.max(9, (w * h) / 20000);
  for (let i = 0; i < w * h; i++) {
    if (seen[i] || away[i] > hard) continue;
    const region = flood([i]);
    if (region.filter((j) => away[j] <= hard).length >= minHole) clear(region);
  }
  return { data: out, width: w, height: h };
}

// The library's own type, so the compiler holds us to what the pipeline really returns.
type Segmenter = import('@huggingface/transformers').BackgroundRemovalPipeline;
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
    return run;
  })().catch((e) => {
    segmenter = null;
    throw e;
  });
  return segmenter;
}

/** Background removal with the model: returns the image with its background made transparent. */
async function removeWithAi(canvas: HTMLCanvasElement, onProgress?: (fraction: number) => void): Promise<Pixels> {
  const run = await loadSegmenter(onProgress);
  // One image in, one image out: the cut-out as RGBA at the input's size.
  const { data, width, height, channels } = await run(canvas.toDataURL('image/png'));
  if (channels === 4) return { data: new Uint8ClampedArray(data), width, height };
  const ctx = canvas.getContext('2d')!;
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < width * height; i++) img.data[i * 4 + 3] = data[i * channels];
  return img;
}

/** Crops away empty margins, keeping a little breathing room. */
export function trim(img: Pixels): Pixels {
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
  return { data: out, width: cw, height: ch };
}

async function toPng(img: Pixels): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;
  canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Couldn’t save the image.'))), 'image/png'));
}

/**
 * Prepares an uploaded logo. With `removeBackground`, a flat or smoothly shaded background goes
 * instantly and any other background goes through the model. SVGs are kept as they are.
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
  let out: Pixels;
  let method: Method;
  if (a.transparent) {
    out = img;
    method = 'kept';
  } else if (a.backdrop) {
    out = removeBackdrop(img, a.backdrop);
    method = 'colour';
  } else {
    out = await removeWithAi(canvas, onProgress);
    method = 'ai';
  }
  const trimmed = trim(out);
  const blob = await toPng(trimmed);
  return { blob, url: URL.createObjectURL(blob), method, width: trimmed.width, height: trimmed.height };
}
