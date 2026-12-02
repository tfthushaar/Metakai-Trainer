import { sizeFor } from '../responsive';

describe('screen size', () => {
  it('keeps the phone layout on phones and narrow windows', () => {
    expect(sizeFor(390, 844, true)).toMatchObject({ wide: false, rail: 0, columns: 1 });
    expect(sizeFor(1400, 900, false)).toMatchObject({ wide: false, columns: 1 });
    expect(sizeFor(860, 900, true).wide).toBe(false);
  });

  it('uses a rail and columns that fit the window on computers', () => {
    const tablet = sizeFor(1024, 768, true);
    expect(tablet).toMatchObject({ wide: true, railLabels: false, rail: 84, columns: 2 });
    const laptop = sizeFor(1440, 900, true);
    expect(laptop.railLabels).toBe(true);
    expect(laptop.columns).toBe(3);
    expect(sizeFor(2560, 1440, true).columns).toBe(3);
  });

  it('keeps forms readable without hard-coding one width', () => {
    expect(sizeFor(1024, 768, true).readable).toBeLessThan(sizeFor(1600, 900, true).readable);
    expect(sizeFor(3000, 1600, true).readable).toBe(960);
  });
});
