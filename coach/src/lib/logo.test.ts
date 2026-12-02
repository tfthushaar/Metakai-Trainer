import { describe, expect, it } from 'vitest';

import { analyse, removeBackdrop, trim, type Pixels } from './logo';

type Paint = (x: number, y: number) => [number, number, number, number?];

function image(w: number, h: number, paint: Paint): Pixels {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [r, g, b, a = 255] = paint(x, y);
      data.set([r, g, b, a], (y * w + x) * 4);
    }
  return { data, width: w, height: h };
}

const alphaAt = (img: Pixels, x: number, y: number) => img.data[(y * img.width + x) * 4 + 3];

/**
 * A gym-style badge: a red disc with a white triangle inside it and a white "wordmark" bar below,
 * over whatever background `bg` paints.
 */
const badge =
  (bg: Paint): Paint =>
  (x, y) => {
    const inDisc = (x - 60) ** 2 + (y - 50) ** 2 < 30 ** 2;
    const inTriangle = y > 35 && y < 62 && Math.abs(x - 60) < (y - 35) * 0.5;
    if (inDisc) return inTriangle ? [255, 255, 255] : [230, 60, 40];
    if (y > 92 && y < 104 && x > 30 && x < 90) return [255, 255, 255];
    return bg(x, y);
  };

const gradient: Paint = (x, y) => [Math.round(30 + 200 * (x / 120)), Math.round(90 + 80 * (y / 120)), Math.round(200 - 160 * (x / 120))];

describe('logo background removal', () => {
  it('reads a gradient background and removes only what is connected to the edge', () => {
    const img = image(120, 120, badge(gradient));
    const a = analyse(img);
    expect(a.transparent).toBe(false);
    expect(a.backdrop).not.toBeNull();
    const out = removeBackdrop(img, a.backdrop!);
    // Background, at the corners and between the parts of the logo.
    for (const [x, y] of [[0, 0], [119, 0], [0, 119], [119, 119], [60, 85], [10, 60]]) expect(alphaAt(out, x, y)).toBe(0);
    // The disc, the white triangle it encloses, and the white wordmark all stay solid.
    for (const [x, y] of [[45, 50], [60, 55], [60, 98], [35, 98]]) expect(alphaAt(out, x, y)).toBe(255);
  });

  it('keeps a logo that touches the edge of a plain background', () => {
    const img = image(100, 80, (x, y) => (x > 70 && y > 20 && y < 60 ? [20, 20, 20] : [255, 255, 255]));
    const a = analyse(img);
    expect(a.backdrop).not.toBeNull();
    const out = removeBackdrop(img, a.backdrop!);
    expect(alphaAt(out, 0, 0)).toBe(0);
    expect(alphaAt(out, 99, 40)).toBe(255);
    expect(alphaAt(out, 80, 40)).toBe(255);
  });

  it('clears background showing through letters, on plain and shaded backgrounds', () => {
    // An "O": a dark ring whose middle is background.
    const ring = (bg: Paint): Paint => (x, y) => {
      const r = Math.hypot(x - 50, y - 50);
      return r > 16 && r < 30 ? [20, 20, 20] : bg(x, y);
    };
    for (const bg of [(() => [255, 255, 255]) as Paint, gradient]) {
      const img = image(100, 100, ring(bg));
      const out = removeBackdrop(img, analyse(img).backdrop!);
      expect(alphaAt(out, 50, 50)).toBe(0);
      expect(alphaAt(out, 0, 0)).toBe(0);
      expect(alphaAt(out, 50, 73)).toBe(255);
    }
  });

  it('keeps a speck of background colour inside the artwork', () => {
    const img = image(100, 100, (x, y) => {
      if (x === 50 && y === 50) return [255, 255, 255];
      return Math.abs(x - 50) < 20 && Math.abs(y - 50) < 20 ? [20, 20, 20] : [255, 255, 255];
    });
    const out = removeBackdrop(img, analyse(img).backdrop!);
    expect(alphaAt(out, 50, 50)).toBe(255);
    expect(alphaAt(out, 5, 5)).toBe(0);
  });

  it('leaves a busy, photo-like background to the model', () => {
    let seed = 7;
    const noise = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) % 256;
    const img = image(120, 120, badge(() => [noise(), noise(), noise()]));
    expect(analyse(img).backdrop).toBeNull();
  });

  it('notices a logo that is already transparent', () => {
    const img = image(60, 60, (x, y) => (Math.abs(x - 30) < 10 && Math.abs(y - 30) < 10 ? [0, 0, 0, 255] : [0, 0, 0, 0]));
    expect(analyse(img).transparent).toBe(true);
  });

  it('trims empty margins to the logo with a little room', () => {
    const img = image(100, 100, (x, y) => (x >= 40 && x < 60 && y >= 30 && y < 50 ? [0, 0, 0, 255] : [0, 0, 0, 0]));
    const t = trim(img);
    expect(t.width).toBeGreaterThanOrEqual(20);
    expect(t.width).toBeLessThan(26);
    expect(t.height).toBeGreaterThanOrEqual(20);
    expect(t.height).toBeLessThan(26);
  });
});
