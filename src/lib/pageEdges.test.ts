import { describe, expect, it } from 'vitest';
import { isDark, parseColor, toHex } from './pageEdges';

describe('page edge colours', () => {
  it('reads the colour formats browsers compute', () => {
    expect(parseColor('rgb(250, 245, 240)')).toEqual([250, 245, 240]);
    expect(parseColor('rgba(23, 18, 43, 1)')).toEqual([23, 18, 43]);
    expect(parseColor('color(srgb 1 0.5 0 / 0.94)')).toEqual([255, 127.5, 0]);
    expect(parseColor('#3A2930')).toEqual([58, 41, 48]);
  });
  it('treats see-through colours as no colour (the page behind decides)', () => {
    expect(parseColor('rgba(0, 0, 0, 0)')).toBeNull();
    expect(parseColor('transparent')).toBeNull();
    expect(parseColor('rgba(255, 255, 255, 0.2)')).toBeNull();
    expect(parseColor('')).toBeNull();
  });
  it('writes hex for theme-color', () => {
    expect(toHex([250, 245, 240])).toBe('#faf5f0');
    expect(toHex([255, 127.5, 0])).toBe('#ff8000');
  });
  it('picks light status-bar text over dark headers only', () => {
    expect(isDark([58, 41, 48])).toBe(true);
    expect(isDark([17, 17, 17])).toBe(true);
    expect(isDark([250, 245, 240])).toBe(false);
    expect(isDark([255, 214, 51])).toBe(false);
  });
});
