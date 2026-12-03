import { describe, expect, it } from 'vitest';
import { textScale, TEXT_SCALE_MAX } from './textSize';

describe('textScale', () => {
  it('keeps the designed size at the default iPhone text size and below it', () => {
    expect(textScale(17)).toBe(1);
    expect(textScale(14)).toBe(1);
  });
  it('follows larger text sizes in 5% steps', () => {
    expect(textScale(19)).toBe(1.1);
    expect(textScale(21)).toBe(1.25);
  });
  it('stops at the cap the screens are checked at', () => {
    expect(textScale(28)).toBe(TEXT_SCALE_MAX);
    expect(textScale(53)).toBe(TEXT_SCALE_MAX);
  });
  it('ignores a size it cannot read', () => {
    expect(textScale(Number.NaN)).toBe(1);
    expect(textScale(0)).toBe(1);
  });
});
